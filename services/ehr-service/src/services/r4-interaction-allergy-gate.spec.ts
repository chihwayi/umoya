// R4 / FX-013 + FX-014 RED: interactions & allergies must be un-bypassable
// hard stops, not advisories.
//
// Audit evidence (B-001): DrugInteractionAnalyzer sensitivity 0.301 on the
// 153-pair gold set; rifampicin+dolutegravir, linezolid+SSRI, sildenafil+
// nitrates, QT pairs, rifamycin inductions invisible; names matched with
// .lower().strip() only (brands/salts/INN variants miss); advisory objects
// with no enforcement primitive.
// Audit evidence (F-005 / E2E-007): an `allergy: null` order value was
// silently dropped instead of surfaced as "unknown — confirm before
// prescribing".
//
// Lessons applied from R1–R3 (see prescribing-safety.ts header):
// 1. No optional-parameter skip: the gate input is REQUIRED, omission throws.
// 2. One mechanism: every prescribing path funnels through
//    enforcePrescribingSafety — never a per-route reimplementation.
// 3. Fresh test secrets only (R1 GitGuardian); this spec needs no secrets.
//
// CLINICAL REVIEW (human gate, per remediation exit criteria — not
// self-certified): the gold set below rebuilds the audit's 153-pair intent
// (all named miss classes) plus extensions. It MUST be reviewed by a named
// clinician/pharmacist before the real-patient-pilot gate opens.
//   CLINICAL_REVIEWER: PENDING — requires named clinician/pharmacist
//   sign-off (see remediation/NEEDS_CLINICAL_REVIEW.md).
import {
  normalizeDrugName,
  evaluateInteractions,
  evaluateAllergyGate,
  enforcePrescribingSafety,
  enforcePrescribingSafetyPreAuthorized,
  CURATED_KB_VERSION,
  type PrescribingSafetyInput,
} from './prescribing-safety';
import {
  CURATED_INTERACTIONS,
  INTERACTION_CLASSES,
} from '../config/curated-interactions';

const DOCTOR = { userId: 'doc-1', role: 'doctor' };
const SENIOR = { userId: 'senior-1', role: 'senior_clinician' };
const NURSE = { userId: 'nurse-1', role: 'nurse' };

const VALID_OVERRIDE = {
  reason:
    'Benefit outweighs risk: documented discussion with patient, ECG monitored, cardiology co-signed plan.',
  confirmedAllergyUnknown: true,
};

function input(overrides: Partial<PrescribingSafetyInput> = {}): PrescribingSafetyInput {
  return {
    path: 'direct',
    patientId: 'patient-1',
    newMedication: 'amoxicillin',
    currentMedications: [],
    allergies: [],
    allergyStatusKnown: true,
    ...overrides,
  };
}

// ── FX-013: normalization layer (brand / salt / INN) ──────────────────────

describe('R4 FX-013 normalization (red)', () => {
  test.each([
    ['Coumadin', 'warfarin'],
    ['WARFARIN', 'warfarin'],
    ['warfarin sodium', 'warfarin'],
    ['acetylsalicylic acid', 'aspirin'],
    ['Bactrim', 'cotrimoxazole'],
    ['cotrimoxazole', 'cotrimoxazole'],
    ['rifampin', 'rifampicin'],
    ['Rifampicin', 'rifampicin'],
    ['DTG', 'dolutegravir'],
    ['Tylenol', 'paracetamol'],
  ])('%s normalizes to %s', (raw, expected) => {
    expect(normalizeDrugName(raw)).toBe(expected);
  });
});

// ── FX-013: cornerstone pairs flagged BY NAME ─────────────────────────────

describe('R4 FX-013 cornerstone pairs (red)', () => {
  test.each([
    ['rifampicin', 'dolutegravir'],
    ['rifampicin', 'ethinylestradiol'],
    ['sildenafil', 'isosorbide dinitrate'],
    ['linezolid', 'fluoxetine'],
    ['haloperidol', 'erythromycin'],
  ])('%s + %s is a contraindicated hard stop', (a, b) => {
    const result = evaluateInteractions(a, [b]);
    expect(result.blocked).toBe(true);
    expect(result.hits.length).toBeGreaterThan(0);
    expect(result.hits[0].severity).toBe('contraindicated');
  });
});

// ── FX-013: missing classes exist in the curated KB ───────────────────────

describe('R4 FX-013 interaction classes (red)', () => {
  test.each(['serotonin_syndrome', 'qt_prolongation', 'rifamycin_induction'])(
    'curated KB covers class %s',
    (cls) => {
      expect(INTERACTION_CLASSES).toContain(cls);
      expect(
        CURATED_INTERACTIONS.some((e) => e.classes.includes(cls as any)),
      ).toBe(true);
    },
  );

  test('curated KB is versioned and sourced, not silent folklore', () => {
    expect(CURATED_KB_VERSION).toMatch(/^r4\.\d+/);
    for (const entry of CURATED_INTERACTIONS) {
      expect(entry.source && entry.source.length > 0).toBe(true);
    }
  });
});

// ── FX-013: rebuilt gold set, contraindicated sensitivity ≥ 0.95 ──────────

type GoldPair = [string, string, 'contraindicated' | 'major' | 'none'];

const GOLD_SET: GoldPair[] = [
  // Cornerstones (named in the sprint brief — must flag by name).
  ['rifampicin', 'dolutegravir', 'contraindicated'],
  ['rifampicin', 'ethinylestradiol', 'contraindicated'],
  ['sildenafil', 'isosorbide dinitrate', 'contraindicated'],
  ['sildenafil', 'nitroglycerin', 'contraindicated'],
  ['linezolid', 'fluoxetine', 'contraindicated'],
  ['linezolid', 'sertraline', 'contraindicated'],
  ['haloperidol', 'erythromycin', 'contraindicated'],
  ['amiodarone', 'artemether', 'contraindicated'],
  // Serotonin-syndrome class (audit: entirely invisible).
  ['linezolid', 'venlafaxine', 'contraindicated'],
  ['linezolid', 'amitriptyline', 'contraindicated'],
  ['linezolid', 'sumatriptan', 'contraindicated'],
  // QT class (audit: entirely invisible).
  ['haloperidol', 'amiodarone', 'contraindicated'],
  ['ondansetron', 'citalopram', 'contraindicated'],
  ['moxifloxacin', 'erythromycin', 'contraindicated'],
  ['chloroquine', 'halofantrine', 'contraindicated'],
  // Rifamycin inductions (audit: SADC-critical TB/HIV set invisible).
  ['rifampicin', 'nevirapine', 'contraindicated'],
  ['rifampicin', 'lopinavir', 'contraindicated'],
  ['rifampicin', 'carbamazepine', 'contraindicated'],
  ['rifampicin', 'phenytoin', 'contraindicated'],
  // Chelation / loss-of-effect.
  ['dolutegravir', 'aluminium hydroxide', 'major'],
  // Nephro/ototoxic, metabolic, activation blocks (audit miss list).
  ['gentamicin', 'furosemide', 'major'],
  ['gemfibrozil', 'simvastatin', 'contraindicated'],
  ['carbapenem', 'valproate', 'contraindicated'],
  ['meropenem', 'sodium valproate', 'contraindicated'],
  ['azathioprine', 'allopurinol', 'contraindicated'],
  ['methotrexate', 'cotrimoxazole', 'contraindicated'],
  ['methotrexate', 'ibuprofen', 'contraindicated'],
  ['lithium', 'ibuprofen', 'contraindicated'],
  ['lithium', 'hydrochlorothiazide', 'major'],
  ['clopidogrel', 'omeprazole', 'major'],
  ['tamoxifen', 'paroxetine', 'major'],
  ['codeine', 'paroxetine', 'major'],
  ['tramadol', 'fluoxetine', 'contraindicated'],
  // Brand/salt/INN spelling variants must hit the same concept.
  ['Coumadin', 'aspirin', 'major'],
  ['warfarin sodium', 'IBUPROFEN', 'major'],
  ['rifampin', 'DTG', 'contraindicated'],
  ['Bactrim', 'warfarin', 'major'],
  // Previously-working core (must not regress).
  ['warfarin', 'fluconazole', 'major'],
  ['warfarin', 'metronidazole', 'major'],
  ['warfarin', 'aspirin', 'major'],
  ['simvastatin', 'clarithromycin', 'major'],
  ['theophylline', 'ciprofloxacin', 'major'],
  ['digoxin', 'amiodarone', 'major'],
  // True negatives (specificity guard — must stay clear).
  ['amoxicillin', 'paracetamol', 'none'],
  ['metformin', 'lisinopril', 'none'],
  ['omeprazole', 'salbutamol', 'none'],
];

describe('R4 FX-013 rebuilt gold set (red)', () => {
  test('contraindicated-class sensitivity >= 0.95', () => {
    const positives = GOLD_SET.filter(([, , e]) => e === 'contraindicated');
    const detected = positives.filter(
      ([a, b]) => evaluateInteractions(a, [b]).blocked,
    ).length;
    expect(detected / positives.length).toBeGreaterThanOrEqual(0.95);
  });

  test('major-class sensitivity does not regress below 0.80', () => {
    const majors = GOLD_SET.filter(([, , e]) => e === 'major');
    const detected = majors.filter(([a, b]) => {
      const r = evaluateInteractions(a, [b]);
      return r.blocked || r.hits.length > 0;
    }).length;
    expect(detected / majors.length).toBeGreaterThanOrEqual(0.8);
  });

  // Owner decision (DECISIONS_NEEDED.md, 2026-12-11): pairs outside the
  // pilot KB's coverage must return NOT_CHECKED, never an implicit clean.
  // These are genuine, clinically plausible pairs with no KB entry — not
  // edge-case garbage — and the evaluator must say so explicitly.
  test.each([
    ['amoxicillin', 'paracetamol'],
    ['metformin', 'lisinopril'],
    ['omeprazole', 'salbutamol'],
    ['hydrochlorothiazide', 'amlodipine'],
    ['atenolol', 'amoxicillin'],
  ])('uncovered pair %s + %s is NOT_CHECKED, never implicit clear', (a, b) => {
    const r = evaluateInteractions(a, [b]);
    expect(r.blocked).toBe(false);
    expect(r.hits).toEqual([]);
    expect(r.notChecked).toBe(true);
    expect(r.uncheckedPairs).toContainEqual([expect.any(String), expect.any(String)]);
  });

  test('pairs inside KB coverage are CHECKED (notChecked false)', () => {
    expect(evaluateInteractions('rifampicin', ['dolutegravir']).notChecked).toBe(false);
    expect(evaluateInteractions('warfarin', ['fluconazole']).notChecked).toBe(false);
  });
});

// ── FX-013 coverage honesty: NOT_CHECKED surfaces like PROMPT_UNKNOWN ─────

describe('R4 FX-013 NOT_CHECKED enforcement (red)', () => {
  test('uncovered pair blocks without explicit confirmation', () => {
    expect(() =>
      enforcePrescribingSafety(
        input({ newMedication: 'amlodipine', currentMedications: ['hydrochlorothiazide'] }),
        DOCTOR,
      ),
    ).toThrow(/INTERACTION_NOT_CHECKED/);
  });

  test('uncovered pair proceeds with explicit confirmation + audit', () => {
    const audits: any[] = [];
    const result = enforcePrescribingSafety(
      input({ newMedication: 'amlodipine', currentMedications: ['hydrochlorothiazide'] }),
      DOCTOR,
      {
        reason: VALID_OVERRIDE.reason,
        confirmedInteractionsNotChecked: true,
        audit: (e) => audits.push(e),
      },
    );
    expect(result.verified).toBe(true);
    expect(result.interaction.notChecked).toBe(true);
    expect(audits.some((e) => e.kind === 'INTERACTION_NOT_CHECKED_CONFIRMED')).toBe(true);
  });

  test('single-drug order with no pairs is not NOT_CHECKED', () => {
    const r = evaluateInteractions('amlodipine', []);
    expect(r.notChecked).toBe(false);
    expect(r.blocked).toBe(false);
  });
});

// ── FX-014: allergy gate ──────────────────────────────────────────────────

describe('R4 FX-014 allergy gate (red)', () => {
  test('live order for a penicillin-allergic patient is BLOCKED', () => {
    const r = evaluateAllergyGate('amoxicillin', [
      { allergen: 'penicillin', severity: 'severe' },
    ]);
    expect(r.decision).toBe('BLOCK');
  });

  test('cross-reactive drug is flagged, not just exact-name matches', () => {
    const r = evaluateAllergyGate('ceftriaxone', [
      { allergen: 'penicillin', severity: 'severe' },
    ]);
    expect(r.decision).toBe('BLOCK');
    expect(r.crossReactive).toBe(true);
  });

  test('unknown allergy status (null) is an explicit PROMPT, never a silent pass', () => {
    const r = evaluateAllergyGate('amoxicillin', null);
    expect(r.decision).toBe('PROMPT_UNKNOWN');
  });

  test('empty list with known status passes cleanly', () => {
    const r = evaluateAllergyGate('amoxicillin', []);
    expect(r.decision).toBe('PASS');
  });
});

// ── One mechanism: every path funnels through the same gate ───────────────

const PATHS = [
  'direct',
  'order-set',
  'telemedicine',
  'refill',
  'substitution',
  'dispense',
  'offline-replay',
] as const;

describe('R4 one-mechanism gate across every prescribing path (red)', () => {
  test.each(PATHS)('path %s: contraindicated pair blocked', (path) => {
    expect(() =>
      enforcePrescribingSafety(
        input({
          path,
          newMedication: 'rifampicin',
          currentMedications: ['dolutegravir'],
        }),
        DOCTOR,
      ),
    ).toThrow(/CONTRAINDICATED/);
  });

  test.each(PATHS)('path %s: penicillin-allergic order blocked', (path) => {
    expect(() =>
      enforcePrescribingSafety(
        input({
          path,
          newMedication: 'amoxicillin',
          allergies: [{ allergen: 'penicillin', severity: 'severe' }],
        }),
        DOCTOR,
      ),
    ).toThrow(/ALLERGY/);
  });

  test.each(PATHS)('path %s: unknown allergy status blocks without explicit ack', (path) => {
    expect(() =>
      enforcePrescribingSafety(input({ path, allergies: null }), DOCTOR),
    ).toThrow(/ALLERGY_STATUS_UNKNOWN/);
  });

  test('gate input is REQUIRED — omission throws, never silently skips', () => {
    expect(() => enforcePrescribingSafety(undefined as any, DOCTOR)).toThrow();
    expect(() => enforcePrescribingSafety(input(), undefined as any)).toThrow();
  });

  test('override: wrong role, short reason, or missing reason all rejected', () => {
    const blocked = input({
      newMedication: 'rifampicin',
      currentMedications: ['dolutegravir'],
    });
    expect(() =>
      enforcePrescribingSafety(blocked, NURSE, {
        reason:
          'A sufficiently long reason that still fails on role grounds alone here.',
      }),
    ).toThrow(/role/i);
    expect(() => enforcePrescribingSafety(blocked, DOCTOR)).toThrow(
      /override/i,
    );
    expect(() =>
      enforcePrescribingSafety(blocked, DOCTOR, { reason: 'too short' }),
    ).toThrow(/reason/i);
  });

  test('override: senior role + reasoned + audited passes and records audit', () => {
    const audits: any[] = [];
    const result = enforcePrescribingSafety(
      input({
        newMedication: 'rifampicin',
        currentMedications: ['dolutegravir'],
      }),
      SENIOR,
      { ...VALID_OVERRIDE, audit: (e) => audits.push(e) },
    );
    expect(result.overridden).toBe(true);
    expect(audits.length).toBe(1);
    expect(audits[0].overrideReason).toContain('Benefit outweighs risk');
  });

  test('pre-authorized system caller is a NAMED function, not an omitted arg', () => {
    const result = enforcePrescribingSafetyPreAuthorized(
      input({ path: 'order-set', newMedication: 'paracetamol' }),
      { reason: 'Order-set protocol capital ward round, safety-screened formulary item.' },
    );
    expect(result.verified).toBe(true);
    expect(result.overridden).toBe(false);
  });

  // Landmine regression: the pre-authorized path must NEVER auto-override.
  // No reason string, however long, may carry a blocked order through —
  // blocks surface up to a real clinician on the interactive path instead.
  test.each([
    ['contraindicated interaction', { newMedication: 'rifampicin', currentMedications: ['dolutegravir'] }],
    ['allergy block', { newMedication: 'amoxicillin', allergies: [{ allergen: 'penicillin', severity: 'severe' }] }],
    ['unknown allergy status', { newMedication: 'amoxicillin', allergies: null }],
    ['uncovered interaction pair', { newMedication: 'amlodipine', currentMedications: ['hydrochlorothiazide'] }],
  ])('pre-authorized call with %s throws and cannot be overridden', (_label, patch) => {
    const audits: any[] = [];
    expect(() =>
      enforcePrescribingSafetyPreAuthorized(input({ path: 'order-set', ...patch } as any), {
        reason:
          'A very long and thoroughly documented pre-authorization reason that would previously have sailed through checkOverride on the hardcoded doctor role without any real role check happening at all.',
        audit: (e) => audits.push(e),
      }),
    ).toThrow();
    expect(audits.filter((e) => e.kind === 'CONTRAINDICATED_INTERACTION' || e.kind === 'ALLERGY_CONTRAINDICATION').length).toBe(0);
  });
});

// ── Wiring: every prescribing path funnels through THE gate ───────────────
// Guards against future per-route reimplementations (R2/R3 lesson 2): if a
// new prescribing path is added without the gate, extend this list rather
// than duplicating the check.
describe('R4 single-mechanism wiring (red)', () => {
  const fs = require('fs') as typeof import('fs');
  const path = require('path') as typeof import('path');
  const root = __dirname;
  const usesGate = (file: string) =>
    fs.readFileSync(path.join(root, file), 'utf8').includes('enforcePrescribingSafety');

  test.each([
    ['direct API', 'prescription.service.ts'],
    ['order sets', 'order.service.ts'],
    ['telemedicine mid-call Rx', 'digital-prescription.service.ts'],
    ['pharmacy substitution', 'drug-substitution.service.ts'],
    ['pharmacy dispense', 'pharmacy.service.ts'],
    ['offline-then-sync replay', 'offline-sync.service.ts'],
    ['override endpoint (re-verifies)', 'pharmacy.service.ts'],
  ])('%s calls the single gate', (_label, file) => {
    expect(usesGate(file)).toBe(true);
  });

  test('refill fulfillment routes through gated dispense (no separate ungated refill writer)', () => {
    const portal = fs.readFileSync(path.join(root, 'patient-portal.service.ts'), 'utf8');
    const createsPrescription = /INSERT INTO prescriptions/.test(portal);
    expect(createsPrescription).toBe(false);
  });
});
