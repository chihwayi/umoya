import { Injectable, Logger, Optional } from '@nestjs/common';
import { createHash } from 'crypto';
import { ConsentEnforcementService } from './consent-enforcement.service';
import { readFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';
import { AbstentionLogService } from './abstention-log.service';
import { scrubFreeText } from './deidentify';

/**
 * R9 / B-017: model-ID pins. Defaults are locked literals (a spec asserts
 * them) so a silent default change fails the build instead of drifting
 * patients onto a new model version. Any pin change is an explicit,
 * reviewed decision — see the r9-llm-hardening pin test.
 */
export const PINNED_DEFAULT_BACKEND = 'ollama';
export const PINNED_DEFAULT_OLLAMA_MODEL = 'llama3.2:3b';
export const PINNED_DEFAULT_ANTHROPIC_MODEL = 'claude-3-5-sonnet-20241022';
export const PINNED_DEFAULT_AZURE_DEPLOYMENT = 'gpt-4o';
export const PINNED_DEFAULT_BEDROCK_MODEL = 'anthropic.claude-3-5-sonnet-20241022-v2:0';

/**
 * R9 / S-011: external-transfer switch. Non-local backends send prompts to
 * third-party providers — that requires an evidenced data-processing
 * arrangement, not just consent. Until LLM_EXTERNAL_DPA_CONFIRMED=true is
 * set (out-of-band, by whoever owns the provider DPA), external backends
 * refuse and the call abstains visibly. Local Ollama is exempt: prompts
 * never leave the host.
 */
const EXTERNAL_BACKENDS: ReadonlySet<string> = new Set(['azure_openai', 'aws_bedrock', 'anthropic']);

export function externalTransferApproved(): boolean {
  return process.env.LLM_EXTERNAL_DPA_CONFIRMED === 'true';
}

export interface LlmGenerateOptions {
  context: string;
  maxTokens?: number;
  temperature?: number;
  // R7 / S-010: when the prompt carries a specific patient's PHI, set
  // patientId so the ai-processing consent gate can enforce. Callers that
  // pass patient text without an id cannot be gated — pass the id.
  patientId?: string;
  accessor?: { userId: string; role: string; facilityId?: string | null };
}

export interface LlmGenerateResult {
  text: string;
  model: string;
  backend: string;
  latencyMs: number;
}

type Backend = 'ollama' | 'azure_openai' | 'aws_bedrock' | 'anthropic';

@Injectable()
export class ClinicalLlmService {
  private readonly logger = new Logger(ClinicalLlmService.name);
  private readonly backend: Backend;
  private readonly timeoutMs = 15_000;

  constructor(
    @Optional() private readonly abstentionLog?: AbstentionLogService,
    @Optional() private readonly consentEnforcement?: ConsentEnforcementService,
  ) {
    // R9 / B-017: resolved once at boot and reported everywhere (audit,
    // result.model) so the exact model is always visible, never drifted.
    // Dispatch uses this.model (never re-reads env) so the pin cannot drift
    // between construction and the actual call.
    this.backend = (process.env.CLINICAL_LLM_BACKEND ?? PINNED_DEFAULT_BACKEND) as Backend;
    this.model =
      this.backend === 'anthropic'
        ? (process.env.ANTHROPIC_MODEL ?? PINNED_DEFAULT_ANTHROPIC_MODEL)
        : this.backend === 'azure_openai'
          ? (process.env.AZURE_OPENAI_DEPLOYMENT ?? PINNED_DEFAULT_AZURE_DEPLOYMENT)
          : this.backend === 'aws_bedrock'
            ? (process.env.BEDROCK_MODEL_ID ?? PINNED_DEFAULT_BEDROCK_MODEL)
            : (process.env.OLLAMA_MODEL ?? PINNED_DEFAULT_OLLAMA_MODEL);
  }

  private readonly model: string;

  getModel(): string {
    return this.model;
  }

  /**
   * R9 / B-017: resolve the patient's recorded names so prompts can be
   * scrubbed against them before leaving. Best-effort: any failure yields
   * no names (the bare-name rules still apply), never a throw.
   */
  private async resolveKnownNames(db: any, patientId?: string): Promise<string[]> {
    if (!db || !patientId) return [];
    try {
      const res = await db.query(
        `SELECT first_name, last_name FROM patients WHERE id = $1 LIMIT 1`,
        [patientId],
      );
      // pg returns { rows } while unit mocks resolve a bare array — accept both.
      const row = Array.isArray(res) ? res[0] : res?.rows?.[0];
      return [row?.first_name, row?.last_name].filter(
        (n: unknown): n is string => typeof n === 'string' && n.trim().length > 1,
      );
    } catch {
      return [];
    }
  }

  async generate(
    prompt: string,
    opts: LlmGenerateOptions,
    db?: any,
  ): Promise<LlmGenerateResult | null> {
    const start = Date.now();
    const promptHash = createHash('sha256').update(prompt).digest('hex').slice(0, 16);

    // R7 / S-010: patient-PHI prompts sent to an LLM provider cross a
    // storage boundary (provider-side data). ai-processing consent is
    // required; denial abstains visibly (null + audit + abstention log) —
    // the generate() contract already returns null on failure paths.
    if (opts?.patientId && db) {
      const enforcement = this.consentEnforcement ?? new ConsentEnforcementService();
      try {
        await enforcement.requireConsent(
          db,
          opts.accessor ?? { userId: 'system-llm-call', role: 'system', facilityId: null },
          opts.patientId,
          'ai-processing',
          `llm:${opts.context}`,
        );
      } catch (consentError: any) {
        const latencyMs = Date.now() - start;
        this.logger.warn(`ClinicalLlmService consent-blocked: ${consentError?.message}`);
        await this.auditLog(
          db, opts.context, this.backend, 'consent-blocked',
          promptHash, null, latencyMs, false, consentError?.message ?? 'consent denied',
        );
        await this.abstentionLog?.log(db, `clinical_llm:${opts.context}`, 'consent-blocked', {
          errorDetail: consentError?.message,
        });
        return null;
      }
    }

    // R9 / B-017: strip person names from every prompt before it leaves.
    // Known record names when resolvable, plus the scrubber's bare-name
    // rules always. The LLM documents clinical facts; it never needs
    // identities. The prompt hash below covers the SCRUBBED prompt (what
    // actually leaves), not the raw input.
    let scrubbedPrompt: string;
    try {
      const knownNames = await this.resolveKnownNames(db, opts?.patientId);
      scrubbedPrompt = scrubFreeText(prompt, knownNames.length > 0 ? { names: knownNames } : {}).text;
    } catch (scrubError: any) {
      const latencyMs = Date.now() - start;
      this.logger.warn(`ClinicalLlmService scrub-failed, abstaining: ${scrubError?.message}`);
      if (db) {
        await this.auditLog(
          db, opts.context, this.backend, 'scrub-failed',
          promptHash, null, latencyMs, false, 'prompt scrub failed — raw prompt never sent',
        );
      }
      return null;
    }
    const scrubbedHash = createHash('sha256').update(scrubbedPrompt).digest('hex').slice(0, 16);

    // R9 / S-011: external transfer requires an evidenced DPA, not just
    // consent. Without LLM_EXTERNAL_DPA_CONFIRMED=true the call abstains
    // visibly (audited) — local Ollama is exempt, its prompts never leave.
    if (EXTERNAL_BACKENDS.has(this.backend) && !externalTransferApproved()) {
      const latencyMs = Date.now() - start;
      this.logger.warn(`ClinicalLlmService dpa-blocked: backend=${this.backend} model=${this.model}`);
      if (db) {
        await this.auditLog(
          db, opts.context, this.backend, 'dpa-blocked',
          scrubbedHash, null, latencyMs, false,
          'LLM_EXTERNAL_DPA_CONFIRMED is not set — external transfer refused',
        );
      }
      await this.abstentionLog?.log(db, `clinical_llm:${opts.context}`, 'dpa-blocked', {
        errorDetail: 'external transfer without DPA confirmation',
      });
      return null;
    }

    try {
      const result = await this.withTimeout(
        this.dispatchToBackend(scrubbedPrompt, opts),
        this.timeoutMs,
      );
      const latencyMs = Date.now() - start;
      result.latencyMs = latencyMs;

      if (db) {
        await this.auditLog(
          db, opts.context, result.backend, result.model,
          scrubbedHash, result.text.length, latencyMs, true, null,
        );
      }

      return result;
    } catch (err: any) {
      const latencyMs = Date.now() - start;
      const msg = err?.message ?? 'unknown error';
      this.logger.warn(`ClinicalLlmService [${this.backend}] failed: ${msg}`);

      if (db) {
        await this.auditLog(
          db, opts.context, this.backend, 'unknown',
          promptHash, null, latencyMs, false, msg,
        );
        await this.abstentionLog?.log(db, `clinical_llm:${opts.context}`, 'timeout', {
          errorDetail: msg,
        });
      }

      return null;
    }
  }

  getBackend(): string {
    return this.backend;
  }

  isConfigured(): boolean {
    switch (this.backend) {
      case 'ollama':
        return !!process.env.OLLAMA_BASE_URL;
      case 'azure_openai':
        return !!(process.env.AZURE_OPENAI_ENDPOINT && process.env.AZURE_OPENAI_API_KEY);
      case 'aws_bedrock':
        return !!(
          (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) ||
          process.env.AWS_PROFILE
        );
      case 'anthropic':
        return !!process.env.ANTHROPIC_API_KEY;
      default:
        return false;
    }
  }

  private async dispatchToBackend(
    prompt: string,
    opts: LlmGenerateOptions,
  ): Promise<LlmGenerateResult> {
    switch (this.backend) {
      case 'ollama':        return this.callOllama(prompt, opts);
      case 'azure_openai':  return this.callAzureOpenAI(prompt, opts);
      case 'aws_bedrock':   return this.callAwsBedrock(prompt, opts);
      case 'anthropic':     return this.callAnthropic(prompt, opts);
      default:
        throw new Error(`Unknown CLINICAL_LLM_BACKEND: ${this.backend}`);
    }
  }

  private async callOllama(
    prompt: string,
    opts: LlmGenerateOptions,
  ): Promise<LlmGenerateResult> {
    const base = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
    const model = this.model;
    const res = await fetch(`${base}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        options: {
          num_predict: opts.maxTokens ?? 512,
          temperature: opts.temperature ?? 0.3,
        },
      }),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const json = await res.json() as { response: string };
    return { text: json.response.trim(), model, backend: 'ollama', latencyMs: 0 };
  }

  private async callAzureOpenAI(
    prompt: string,
    opts: LlmGenerateOptions,
  ): Promise<LlmGenerateResult> {
    const endpoint = process.env.AZURE_OPENAI_ENDPOINT!;
    const apiKey = process.env.AZURE_OPENAI_API_KEY!;
    const deployment = this.model;
    const apiVersion = process.env.AZURE_OPENAI_API_VERSION ?? '2024-02-01';
    const url =
      `${endpoint}/openai/deployments/${deployment}/chat/completions?api-version=${apiVersion}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
      body: JSON.stringify({
        messages: [
          {
            role: 'system',
            content:
              'You are a concise clinical documentation assistant. ' +
              'Respond only with the requested text.',
          },
          { role: 'user', content: prompt },
        ],
        max_tokens: opts.maxTokens ?? 512,
        temperature: opts.temperature ?? 0.3,
      }),
    });
    if (!res.ok) throw new Error(`Azure OpenAI HTTP ${res.status}`);
    const json = await res.json() as {
      choices: Array<{ message: { content: string } }>;
    };
    const text = json.choices[0]?.message?.content?.trim() ?? '';
    return { text, model: deployment, backend: 'azure_openai', latencyMs: 0 };
  }

  private async callAwsBedrock(
    prompt: string,
    opts: LlmGenerateOptions,
  ): Promise<LlmGenerateResult> {
    const region = process.env.AWS_REGION ?? 'us-east-1';
    const modelId = this.model;
    const bedrockBase = (process.env.BEDROCK_ENDPOINT_URL ?? `https://bedrock-runtime.${region}.amazonaws.com`).replace(/\/$/, '');
    const url = `${bedrockBase}/model/${encodeURIComponent(modelId)}/invoke`;
    const body = JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: opts.maxTokens ?? 512,
      temperature: opts.temperature ?? 0.3,
      messages: [{ role: 'user', content: prompt }],
    });
    const { accessKeyId, secretAccessKey } = this.resolveAwsCredentials();
    const { signAwsRequest } = await import('../utils/aws-sig-v4');
    const headers = await signAwsRequest({
      method: 'POST',
      url,
      region,
      service: 'bedrock',
      body,
      accessKeyId,
      secretAccessKey,
    });
    const res = await fetch(url, { method: 'POST', headers, body });
    if (!res.ok) throw new Error(`AWS Bedrock HTTP ${res.status}`);
    const json = await res.json() as { content: Array<{ text: string }> };
    const text = json.content[0]?.text?.trim() ?? '';
    return { text, model: modelId, backend: 'aws_bedrock', latencyMs: 0 };
  }

  private async callAnthropic(
    prompt: string,
    opts: LlmGenerateOptions,
  ): Promise<LlmGenerateResult> {
    const apiKey = process.env.ANTHROPIC_API_KEY!;
    const model = this.model;
    const baseUrl = (process.env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com').replace(/\/$/, '');
    const res = await fetch(`${baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: opts.maxTokens ?? 512,
        temperature: opts.temperature ?? 0.3,
        messages: [{ role: 'user', content: prompt }],
        system:
          'You are a concise clinical documentation assistant. ' +
          'Respond only with the requested text.',
      }),
    });
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
    const json = await res.json() as { content: Array<{ text: string }> };
    const text = json.content[0]?.text?.trim() ?? '';
    return { text, model, backend: 'anthropic', latencyMs: 0 };
  }

  private resolveAwsCredentials(): { accessKeyId: string; secretAccessKey: string } {
    // Explicit env vars take priority (CI, Docker secrets, ECS task roles via injected env)
    if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
      return {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      };
    }

    // Named profile — reads ~/.aws/credentials (local dev + Docker with mounted volume)
    const profile = process.env.AWS_PROFILE ?? 'default';
    const credFile =
      process.env.AWS_SHARED_CREDENTIALS_FILE ?? join(homedir(), '.aws', 'credentials');

    let content: string;
    try {
      content = readFileSync(credFile, 'utf8');
    } catch {
      throw new Error(
        `AWS credentials not found. Set AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY ` +
        `or ensure ~/.aws/credentials exists with profile [${profile}].`,
      );
    }

    const section = new RegExp(`\\[${profile}\\]([^\\[]*)`, 's').exec(content);
    if (!section) {
      throw new Error(`AWS profile '[${profile}]' not found in ${credFile}`);
    }

    const keyMatch = /aws_access_key_id\s*=\s*(\S+)/.exec(section[1]);
    const secretMatch = /aws_secret_access_key\s*=\s*(\S+)/.exec(section[1]);

    if (!keyMatch || !secretMatch) {
      throw new Error(
        `AWS profile '[${profile}]' is missing aws_access_key_id or aws_secret_access_key`,
      );
    }

    return { accessKeyId: keyMatch[1], secretAccessKey: secretMatch[1] };
  }

  private withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    // B-011/MOAS-17: when `promise` wins the race, the timeout's setTimeout
    // handle was never cleared — it stayed live in the event loop until it
    // fired on its own, which is exactly the open-handle leak Jest flags
    // (--detectOpenHandles) and, in a long-running process, an unbounded
    // number of dangling timers under sustained LLM traffic.
    let timeoutHandle: NodeJS.Timeout;
    const timeout = new Promise<T>((_, reject) => {
      timeoutHandle = setTimeout(() => reject(new Error(`LLM timeout after ${ms}ms`)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutHandle));
  }

  private async auditLog(
    db: any,
    context: string,
    backend: string,
    model: string,
    promptHash: string,
    outputLen: number | null,
    latencyMs: number,
    success: boolean,
    errorMsg: string | null,
  ): Promise<void> {
    try {
      await db.query(
        `INSERT INTO clinical_llm_audit
           (context, backend, model, prompt_hash, output_len, latency_ms, success, error_msg)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [context, backend, model, promptHash, outputLen, latencyMs, success, errorMsg],
      );
    } catch {
      // Audit failure must never block the caller
    }
  }
}
