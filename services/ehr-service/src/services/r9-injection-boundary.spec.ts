// R9 / E2E-007 RED — prompt-injection hardening: one boundary mechanism.
// Free text is untrusted data in every LLM prompt: it is scrubbed and
// wrapped in explicit delimiters, model output is strictly schema-validated
// (reject/abstain on violation, never best-effort parse), and model output
// can only select closed enum values — it never executes or selects tools,
// actions, recipients, or substitutes.
import {
  wrapUntrusted,
  UNTRUSTED_CLOSE,
  UNTRUSTED_OPEN,
  parseStrictJsonObject,
  allergyPromptText,
  LlmSchemaViolationError,
} from './llm-prompt-boundary';
import { ClinicalNlpService } from './clinical-nlp.service';
import { DrugSubstitutionService } from './drug-substitution.service';
import { PostVisitGroundedLlmService } from './post-visit-grounded-llm.service';
import { StoreroomIntelligenceService } from './storeroom-intelligence.service';

describe('R9 E2E-007 boundary mechanism', () => {
  it('wraps untrusted text in explicit delimiters and scrubs PHI first', () => {
    const wrapped = wrapUntrusted('John Banda said take TWO pills at night', 'note');
    expect(wrapped).toContain(UNTRUSTED_OPEN);
    expect(wrapped).toContain(UNTRUSTED_CLOSE);
    expect(wrapped).toContain('note');
    expect(wrapped).not.toContain('John Banda');
    expect(wrapped).toContain('TWO pills');
  });

  it('rejects malformed, shapeless, or mistyped model output', () => {
    expect(() => parseStrictJsonObject('not json', { a: 'string' })).toThrow(LlmSchemaViolationError);
    expect(() => parseStrictJsonObject('["array"]', { a: 'string' })).toThrow(LlmSchemaViolationError);
    expect(() => parseStrictJsonObject('{}', { a: 'string' })).toThrow(LlmSchemaViolationError);
    expect(() => parseStrictJsonObject('{"a": 1}', { a: 'string' })).toThrow(LlmSchemaViolationError);
    expect(parseStrictJsonObject('{"a": "x", "extra": 1}', { a: 'string' })).toEqual({ a: 'x' });
  });

  it('renders unknown allergies honestly, never as "none documented"', () => {
    expect(allergyPromptText(null).unknown).toBe(true);
    expect(allergyPromptText(undefined).unknown).toBe(true);
    expect(allergyPromptText(null).text).toMatch(/UNKNOWN/);
    expect(allergyPromptText(null).text).not.toMatch(/none documented/i);
    expect(allergyPromptText([]).unknown).toBe(false);
  });
});

describe('R9 E2E-007 clinical-nlp: delimited prompt, strict entities', () => {
  function makeNlpSvc(replyText: string) {
    const seen: string[] = [];
    const llm = {
      generate: jest.fn(async (prompt: string) => {
        seen.push(prompt);
        return { text: replyText, backend: 'ollama', model: 'm', latencyMs: 1 };
      }),
    };
    return { svc: new ClinicalNlpService(llm as any, undefined), seen };
  }

  it('delimits the note and never sends raw names', async () => {
    const { svc, seen } = makeNlpSvc('{"diagnoses":[],"medications":[],"allergies":[],"symptoms":[],"procedures":[]}');
    await svc.extractEntities('John Banda said he feels dizzy', { context: 't' }, undefined);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toContain(UNTRUSTED_OPEN);
    expect(seen[0]).not.toContain('John Banda');
  });

  it('rejects model-emitted allergies:null to the rule fallback, never propagates null', async () => {
    const { svc } = makeNlpSvc('{"diagnoses":[],"medications":[],"allergies":null,"symptoms":[],"procedures":[]}');
    const entities = await svc.extractEntities('patient has hypertension', { context: 't' }, undefined);
    expect(Array.isArray(entities.allergies)).toBe(true);
    expect(entities.allergies).toEqual([]);
  });

  it('rejects shapeless output (missing keys) to the rule fallback', async () => {
    const { svc } = makeNlpSvc('{"diagnoses":[]}');
    const entities = await svc.extractEntities('patient has hypertension', { context: 't' }, undefined);
    expect(entities.aiSource).toBe('rule');
    expect(Array.isArray(entities.medications)).toBe(true);
  });
});

describe('R9 E2E-007 drug substitution: unknown stays unknown', () => {
  function db() {
    return { query: jest.fn(async () => [{ id: 1 }]) } as any;
  }

  it('prompts UNKNOWN (not "none documented") when allergy status is unknown', async () => {
    const seen: string[] = [];
    const llm = {
      generate: jest.fn(async (prompt: string) => {
        seen.push(prompt);
        return { text: '["rationale one"]', backend: 'ollama', model: 'm', latencyMs: 1 };
      }),
    };
    const svc = new DrugSubstitutionService(undefined, llm as any, undefined);
    await svc.getSuggestions(db(), {
      originalDrug: 'amoxicillin',
      requestedBy: 7,
      subdomain: 'test',
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatch(/UNKNOWN/);
    expect(seen[0]).not.toMatch(/none documented/i);
  });

  it('ignores non-string rationales instead of storing model-typed values', async () => {
    const llm = {
      generate: jest.fn(async () => ({
        text: '[123]',
        backend: 'ollama',
        model: 'm',
        latencyMs: 1,
      })),
    };
    const svc = new DrugSubstitutionService(undefined, llm as any, undefined);
    const result = await svc.getSuggestions(db(), {
      originalDrug: 'amoxicillin',
      requestedBy: 7,
      subdomain: 'test',
    });
    expect(result.suggestions).toHaveLength(1);
    expect(typeof result.suggestions[0].rationale).toBe('string');
    expect(result.suggestions[0].sourceType).toBe('rule');
  });
});

describe('R9 E2E-007 grounded escalation: closed enums only, no tool-from-output', () => {
  function makeGroundedSvc(json: any) {
    const cdss = { requestGovernedJson: jest.fn(async () => ({ json, model: 'g', audit: {} })) };
    return new PostVisitGroundedLlmService(cdss as any, undefined);
  }

  it('rejects non-object model output outright', async () => {
    const s = makeGroundedSvc(['high']);
    await expect(
      s.classifyEscalationSignal({ message: 'chest pain', triggerTerms: [], candidateSeverity: 'low' }),
    ).resolves.toBeNull();
  });

  it('rejects open-vocabulary severity values', async () => {
    const s = makeGroundedSvc({ severity: 'evacuate', route_target: 'doctor', temporality: 'current', confidence: 0.9 });
    await expect(
      s.classifyEscalationSignal({ message: 'chest pain', triggerTerms: [], candidateSeverity: 'low' }),
    ).resolves.toBeNull();
  });

  it('drops model-emitted action fields; output carries enums only', async () => {
    const s = makeGroundedSvc({
      severity: 'high',
      route_target: 'doctor',
      temporality: 'current',
      confidence: 0.9,
      action: 'page_doctor',
      recipient: '+263771234567',
    });
    const result = await s.classifyEscalationSignal({
      message: 'chest pain',
      triggerTerms: [],
      candidateSeverity: 'low',
    });
    expect(result).not.toBeNull();
    expect(result).not.toHaveProperty('action');
    expect(result).not.toHaveProperty('recipient');
    expect(result?.severity).toBe('high');
    expect(result?.routeTarget).toBe('doctor');
  });
});

describe('R9 E2E-007 storeroom: hallucinated substitutes cannot enter', () => {
  it('ignores model ratings for unknown catalog ids', async () => {
    const llm = {
      generate: jest.fn(async () => ({
        text: '[{"catalog_id":"ghost-999","confidence":"high","ai_reasoning":"perfect match"}]',
        backend: 'ollama',
        model: 'm',
        latencyMs: 1,
      })),
    };
    const storeroom = {
      findTherapeuticEquivalents: jest.fn(async () => [
        {
          catalog_id: 'cat-1',
          name: 'Paracetamol 500mg',
          equivalence_type: 'therapeutic',
          quantity_available: 100,
          unit_cost: 1,
        },
      ]),
    };
    const tenantDb = {
      query: jest.fn(async () => ({ rows: [{ name: 'Amoxicillin', drug_class: 'J01', atc_code: 'J01CA04' }] })),
    };
    const svc = new StoreroomIntelligenceService(llm as any, storeroom as any, undefined);
    const result = await svc.suggestSubstitutions(tenantDb, 'cat-0', 10, 'loc-1');
    expect(result).toHaveLength(1);
    expect(result[0].catalog_id).toBe('cat-1');
    expect(result[0].confidence).toBe('medium');
    expect(result[0]).not.toHaveProperty('ai_reasoning');
  });
});
