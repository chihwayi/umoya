// R10 / B-006 RED — isActionApplicable must fail closed.
//
// Oracle: the deployed HIVB2DT PlanDefinition nests an applicability
// condition with language text/cql-identifier, expression "Guidance"
// (services/ehr-service/who-smart-guidelines/PlanDefinition-HIVB2DT.json).
// The reference CQL (who-smart-guidelines-repos/smart-hiv/input/cql/
// HIVB2DTLogic.cql) defines "Guidance" with real patient-data logic
// ("Age 10 or older" AND tachycardia signs, etc.). No CQL engine exists,
// so the ONLY correct default for an unevaluated condition is NOT
// applicable — the old code returned true, silently granting DAK guidance
// to patients it never evaluated (verified live: 11/11 deployed
// conditions are text/cql-identifier, none match the text/fhirpath
// branch, all fall through to `return true`).
import { WhoSmartGuidelinesService } from './who-smart-guidelines.service';

function svc(): WhoSmartGuidelinesService {
  // Bypass the constructor: it performs startup directory creation and a
  // fire-and-forget filesystem load — irrelevant to the pure gating logic.
  // The logger is a constructor-initialized instance property, so attach a
  // silent double (denials must still be logged — asserted below).
  const s = Object.create(WhoSmartGuidelinesService.prototype);
  s.logger = { warn: jest.fn(), log: jest.fn(), error: jest.fn(), debug: jest.fn() };
  s.planDefinitions = new Map();
  s.questionnaires = new Map();
  s.valueSets = new Map();
  return s;
}

// The REAL deployed nested condition from PlanDefinition-HIVB2DT.json
// (action[0].action[0].condition[0]). A 30-year-old with no serious-illness
// signs is a patient the reference CQL would NOT fire for.
const REAL_B2DT_CONDITION = {
  kind: 'applicability',
  expression: {
    language: 'text/cql-identifier',
    expression: 'Guidance',
  },
};

const B2DT_PATIENT = { age: 30, gender: 'female' };

describe('R10 B-006 fail-closed applicability', () => {
  it('denies the real deployed CQL-gated condition instead of defaulting true', () => {
    const s = svc() as any;
    expect(
      s.isActionApplicable({ id: 'a', condition: [REAL_B2DT_CONDITION] }, B2DT_PATIENT),
    ).toBe(false);
    expect(s.logger.warn).toHaveBeenCalledWith(expect.stringContaining('fail closed'));
  });

  it('denies text/cql conditions (also unevaluated)', () => {
    const s = svc() as any;
    expect(
      s.isActionApplicable(
        {
          id: 'a',
          condition: [{ kind: 'applicability', expression: { language: 'text/cql', expression: 'X' } }],
        },
        B2DT_PATIENT,
      ),
    ).toBe(false);
  });

  it('denies unknown expression languages', () => {
    const s = svc() as any;
    expect(
      s.isActionApplicable(
        {
          id: 'a',
          condition: [{ kind: 'applicability', expression: { language: 'text/unknown', expression: 'X' } }],
        },
        B2DT_PATIENT,
      ),
    ).toBe(false);
  });

  it('denies FHIRPath conditions that fail to evaluate instead of guessing', () => {
    const s = svc() as any;
    expect(
      s.isActionApplicable(
        {
          id: 'a',
          condition: [
            { kind: 'applicability', expression: { language: 'text/fhirpath', expression: '(((invalid' } },
          ],
        },
        B2DT_PATIENT,
      ),
    ).toBe(false);
  });

  it('keeps unconditional actions applicable (valid FHIR semantics)', () => {
    const s = svc() as any;
    expect(s.isActionApplicable({ id: 'a' }, B2DT_PATIENT)).toBe(true);
    expect(s.isActionApplicable({ id: 'a', condition: [] }, B2DT_PATIENT)).toBe(true);
  });

  it('withholds recommendations whose only actions are CQL-gated', () => {
    const s = svc();
    (s as any).planDefinitions.set('hiv-b2', {
      resourceType: 'PlanDefinition',
      id: 'hiv-b2',
      action: [{ id: 'nested', title: 'Danger-sign triage', condition: [REAL_B2DT_CONDITION] }],
    });
    return expect(s.getRecommendations('hiv-b2', B2DT_PATIENT)).resolves.toBeNull();
  });
});
