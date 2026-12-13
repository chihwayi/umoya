// R7 / FX-022 RED — FHIR mapper fidelity (I-001, I-002, I-003, I-006).
//
// Audit reproductions pinned here:
// - I-001: 'ICD-10' (hyphenated) silently drops the coding; canonical
//   'ICD10' works. Unknown systems vanish without warning.
// - I-002: parseDosage extracts only the first number of a combination
//   string ("300/300/50mg" -> 300); fromFhir overwrites real patient
//   instructions with generated dosage text.
// - I-003: moderate severity -> criticality 'low' -> fromFhir 'mild'.
// - I-006: vitalsToFhir emits two standalone Observations instead of the
//   standard BP panel pattern (LOINC 85354-9 with components).
import { ConditionMapper } from '../fhir/mappers/condition.mapper';
import { MedicationRequestMapper } from '../fhir/mappers/medication-request.mapper';
import { AllergyIntoleranceMapper } from '../fhir/mappers/allergy-intolerance.mapper';
import { ObservationMapper } from '../fhir/mappers/observation.mapper';

function problem(overrides: any = {}) {
  return {
    description: 'Hypertension',
    code: 'I10',
    codeSystem: 'ICD-10',
    status: 'active',
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    ...overrides,
  };
}

describe('R7 I-001 mapCodeSystem normalization', () => {
  it("preserves the coding for hyphenated 'ICD-10'", () => {
    const out = ConditionMapper.toFhir(problem({ codeSystem: 'ICD-10' }) as any);
    const systems = (out.code?.coding || []).map((c: any) => c.system);
    expect(systems).toContain('http://hl7.org/fhir/sid/icd-10');
  });

  it('normalizes case/whitespace variants (icd 10, ICD10-CM)', () => {
    const a = ConditionMapper.toFhir(problem({ codeSystem: 'icd 10' }) as any);
    expect((a.code?.coding || []).map((c: any) => c.system)).toContain(
      'http://hl7.org/fhir/sid/icd-10',
    );
    const b = ConditionMapper.toFhir(problem({ codeSystem: 'ICD10-CM' }) as any);
    expect((b.code?.coding || []).map((c: any) => c.system)).toContain(
      'http://hl7.org/fhir/sid/icd-10-cm',
    );
  });

  it('keeps an unknown system visible (warn, never silent drop)', () => {
    const out = ConditionMapper.toFhir(problem({ codeSystem: 'MADE-UP-SYS' }) as any);
    const codings = out.code?.coding || [];
    // Must either preserve under a fallback URI or carry a warning
    // extension — never zero codings for a provided code.
    expect(codings.length).toBeGreaterThan(0);
  });
});

describe('R7 I-002 combination-drug dosage + instructions', () => {
  function rx(overrides: any = {}) {
    return {
      id: 'rx-1',
      medicationName: 'Tenofovir/Lamivudine/Dolutegravir',
      dosage: '300/300/50mg',
      frequency: 'once daily',
      route: 'oral',
      status: 'active',
      prescribedDate: new Date('2026-01-01'),
      createdAt: new Date('2026-01-01'),
      quantity: 30,
      ...overrides,
    };
  }

  it('preserves the full combination dosage string (not first number)', () => {
    const out = MedicationRequestMapper.toFhir(rx() as any);
    const rates = out.dosageInstruction?.[0]?.doseAndRate || [];
    // Every '/'-separated component gets its own entry — not one
    // truncated value.
    expect(rates.length).toBe(3);
    expect(rates.map((r: any) => r.doseQuantity?.value)).toEqual([300, 300, 50]);
    // Full verbatim string must survive somewhere machine-readable.
    expect(JSON.stringify(out)).toContain('300/300/50mg');
  });

  it('keeps patient instructions separate from generated dosage text', () => {
    const out = MedicationRequestMapper.toFhir(
      rx({ instructions: 'Take at bedtime with water' }) as any,
    );
    const back = MedicationRequestMapper.fromFhir(out as any);
    expect(back.instructions).toContain('Take at bedtime with water');
    // Generated dosage text must not masquerade as the patient instruction.
    expect(back.dosage).toContain('300/300/50mg');
  });
});

describe('R7 I-003 allergy severity round trip', () => {
  function allergy(severity: string) {
    return {
      id: 'a-1',
      patientId: 'p-1',
      allergen: 'Penicillin',
      severity,
      recordedAt: new Date('2026-01-01'),
    };
  }

  it.each([['mild'], ['moderate'], ['severe']])(
    'round-trips %s severity exactly',
    (severity: string) => {
      const fhir = AllergyIntoleranceMapper.toFhir(allergy(severity) as any);
      const back = AllergyIntoleranceMapper.fromFhir(fhir as any);
      expect(back.severity).toBe(severity);
    },
  );
});

describe('R7 I-006 BP panel pattern', () => {
  it('emits LOINC 85354-9 panel with systolic/diastolic components', () => {
    const out = ObservationMapper.vitalsToFhir({
      id: 'v-1',
      patientId: 'p-1',
      bloodPressure: '120/80',
      recordedAt: new Date('2026-01-01'),
    } as any);
    const panel = out.find((o: any) =>
      (o.code?.coding || []).some((c: any) => c.code === '85354-9'),
    );
    expect(panel).toBeDefined();
    const compCodes = (panel as any)?.component?.flatMap((c: any) =>
      (c.code?.coding || []).map((x: any) => x.code),
    );
    expect(compCodes).toEqual(expect.arrayContaining(['8480-6', '8462-4']));
  });
});
