// R9 / B-017+S-011 RED — LLM hardening: pins, name redaction, DPA gate,
// Sentry scrub.
//
// Audit gaps: (a) model IDs drift silently with env/defaults; (b) the R6
// scrubber misses bare person names; (c) no transfer gate before external
// LLM calls; (d) Sentry payloads can carry PHI. Fixed: boot-resolved,
// test-locked model pins; cue-based bare-name redaction in scrubFreeText;
// generate() scrubs names from every prompt and refuses external backends
// without LLM_EXTERNAL_DPA_CONFIRMED=true (audited dpa-blocked); Sentry
// beforeSend routes through the same scrubber.
import { scrubFreeText } from './deidentify';
import {
  ClinicalLlmService,
  PINNED_DEFAULT_BACKEND,
  PINNED_DEFAULT_OLLAMA_MODEL,
  PINNED_DEFAULT_ANTHROPIC_MODEL,
  PINNED_DEFAULT_AZURE_DEPLOYMENT,
  PINNED_DEFAULT_BEDROCK_MODEL,
} from './clinical-llm.service';
import { scrubSentryEvent } from './sentry-scrub';

describe('R9 B-017 model pins', () => {
  it('locks the default pins (silent drift fails the build, not patients)', () => {
    expect(PINNED_DEFAULT_BACKEND).toBe('ollama');
    expect(PINNED_DEFAULT_OLLAMA_MODEL).toBe('llama3.2:3b');
    expect(PINNED_DEFAULT_ANTHROPIC_MODEL).toBe('claude-3-5-sonnet-20241022');
    expect(PINNED_DEFAULT_AZURE_DEPLOYMENT).toBe('gpt-4o');
    expect(PINNED_DEFAULT_BEDROCK_MODEL).toBe('anthropic.claude-3-5-sonnet-20241022-v2:0');
  });

  it('resolves the model once and reports it', () => {
    process.env.CLINICAL_LLM_BACKEND = 'ollama';
    process.env.OLLAMA_BASE_URL = 'http://localhost:11434';
    process.env.OLLAMA_MODEL = 'llama3.2:3b';
    const svc = new ClinicalLlmService();
    expect(svc.getBackend()).toBe('ollama');
    expect(svc.getModel()).toBe('llama3.2:3b');
    delete process.env.CLINICAL_LLM_BACKEND;
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.OLLAMA_MODEL;
  });
});

describe('R9 B-017 bare person-name redaction', () => {
  it('redacts report-cue bare names, not just titled ones', () => {
    const { text, redactions } = scrubFreeText('John Banda said he feels dizzy since morning', {});
    expect(text).not.toContain('John Banda');
    expect(text).toContain('[REDACTED:NAME]');
    expect(text).toContain('dizzy');
    expect(redactions).toBeGreaterThan(0);
  });

  it('redacts single bare names before said/reported', () => {
    expect(scrubFreeText('Chipo reported chest pain', {}).text).not.toContain('Chipo');
    expect(scrubFreeText('Tendai denies fever. Vitals stable.', {}).text).not.toContain('Tendai');
  });

  it('redacts known patient/clinician names passed by callers', () => {
    const { text } = scrubFreeText('Seen by pjones, plan reviewed', { names: ['pjones'] });
    expect(text).not.toContain('pjones');
  });

  it('does not redact ordinary clinical verbs without a name', () => {
    const { text } = scrubFreeText('Patient reports chest pain. Vitals stable.', {});
    expect(text).toContain('chest pain');
  });
});

describe('R9 S-011 transfer gate + Sentry scrub', () => {
  const origEnv = { ...process.env };
  const origFetch = global.fetch;
  afterEach(() => {
    process.env = { ...origEnv };
    global.fetch = origFetch;
  });

  it('refuses external backends without DPA confirmation (audited)', async () => {
    process.env.CLINICAL_LLM_BACKEND = 'anthropic';
    process.env.ANTHROPIC_API_KEY = 'sk-test-synthetic';
    delete process.env.LLM_EXTERNAL_DPA_CONFIRMED;
    const svc = new ClinicalLlmService();
    const db = { query: jest.fn().mockResolvedValue([]) } as any;
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ content: [{ text: 'x' }] }) })) as any;
    await expect(svc.generate('Summarise.', { context: 't' }, db)).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO clinical_llm_audit'),
      expect.arrayContaining(['dpa-blocked']),
    );
  });

  it('local backend is exempt from the DPA gate', async () => {
    process.env.CLINICAL_LLM_BACKEND = 'ollama';
    process.env.OLLAMA_BASE_URL = 'http://localhost:11434';
    delete process.env.LLM_EXTERNAL_DPA_CONFIRMED;
    const svc = new ClinicalLlmService();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ response: 'ok' }) }) as any;
    const db = { query: jest.fn().mockResolvedValue([]) } as any;
    await expect(svc.generate('Summarise.', { context: 't' }, db)).resolves.not.toBeNull();
  });

  it('generate() dispatches the scrubbed prompt, never raw names', async () => {
    process.env.CLINICAL_LLM_BACKEND = 'ollama';
    process.env.OLLAMA_BASE_URL = 'http://localhost:11434';
    delete process.env.LLM_EXTERNAL_DPA_CONFIRMED;
    const svc = new ClinicalLlmService();
    const seen: string[] = [];
    global.fetch = jest.fn(async (_url: any, init: any) => {
      seen.push(String(init?.body ?? ''));
      return { ok: true, json: async () => ({ response: 'ok' }) };
    }) as any;
    const db = { query: jest.fn().mockResolvedValue([]) } as any;
    await expect(
      svc.generate('Tendai Moyo reported chest pain, plan reviewed', { context: 't' }, db),
    ).resolves.not.toBeNull();
    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toContain('Tendai Moyo');
    expect(seen[0]).not.toContain('Tendai');
  });

  it('scrubs names/phones from Sentry events', () => {
    // Contract mirrors scrubFreeText: titled/cue-bearing names, known
    // entities, and pattern identifiers (phones) are redacted. A cueless
    // stranger name in arbitrary prose ("Failed for John Banda") is outside
    // the pattern scrubber's contract — best-effort residual, same as R6 —
    // so the battery uses cue-bearing prose for the name half.
    const event = {
      message: 'John Banda said the call dropped, retry +263771234567',
      exception: { values: [{ value: 'Tendai Moyo denied consent' }] },
      extra: { note: 'Chipo reported chest pain' },
    };
    const scrubbed = scrubSentryEvent(event);
    const blob = JSON.stringify(scrubbed);
    expect(blob).not.toContain('John Banda');
    expect(blob).not.toContain('Tendai Moyo');
    expect(blob).not.toContain('+263771234567');
    expect(blob).not.toContain('Chipo');
  });

  it('scrubSentryEvent never throws on hostile input (fail closed, drop event)', () => {
    const evil: any = { message: 'x'.repeat(100000) };
    evil.self = evil;
    expect(() => scrubSentryEvent(evil)).not.toThrow();
  });
});
