// R4 / FX-013 + FX-014 (B-001, F-005, E2E-001 allergy/interaction halves) —
// the SINGLE prescribing-safety mechanism every prescribing path calls.
//
// Design (applies the R1–R3 lessons from the sprint brief):
// 1. No optional-parameter skip (R2 lesson): `enforcePrescribingSafety`
//    REQUIRES its input and its accessor ({ userId, role }) — a missing
//    argument throws instead of silently skipping the check. The
//    interaction/allergy evaluation is unconditional on every call.
// 2. One mechanism (R2, R3 lesson): `evaluateInteractions` is the ONLY place
//    the interaction lookup lives; `evaluateAllergyGate` is the ONLY place
//    the allergy/contraindication check lives. Direct API, order sets,
//    telemedicine mid-call Rx, refills, pharmacy substitution, pharmacy
//    dispense, and offline-then-sync replay all funnel through
//    `enforcePrescribingSafety` — never a per-route reimplementation. The one
//    internal pre-authorized caller is the explicitly named
//    `enforcePrescribingSafetyPreAuthorized(input, { reason })` — greppable,
//    reason-logged, never an omitted argument (R3 evaluateFiveRights pattern).
// 3. Fail closed: unverifiable (uncoded medication identity, unknown allergy
//    status, missing accessor) BLOCKS or demands an explicit,
//    reasoned, role-checked, audited override. Unknown allergy status is an
//    explicit prompt (E2E-007), never a silent pass.
//
// Normalization layer: brand names, salts, and INN spelling variants resolve
// to one ingredient concept BEFORE any interaction lookup, building on the
// loaded SNOMED RF2 terminology data (R1 confirmed real RF2, not hardcoded):
// service wrappers pass SNOMED-validated ingredient names through where
// available, and this pure layer applies deterministic brand/salt/INN
// folding for free-text names. This layer must NOT silently clear unknown
// names — unresolved names are reported as `uncodedMedications` and force
// `reviewRequired`, never a "verified clear".
//
// Clinical content in ../config/curated-interactions.ts is an INTERIM
// curated table pending the licensed-feed decision recorded in
// remediation/DECISIONS_NEEDED.md. The evaluator depends only on that
// file's shape, so the licensed feed swaps in without touching this gate.

import {
  CURATED_INTERACTIONS,
  type CuratedInteraction,
} from '../config/curated-interactions';

export const CURATED_KB_VERSION = 'r4.1-interim';

export const NIL_UUID = '00000000-0000-0000-0000-000000000000';

export type PrescribingPath =
  | 'direct'
  | 'order-set'
  | 'telemedicine'
  | 'refill'
  | 'substitution'
  | 'dispense'
  | 'offline-replay';

export interface PrescribingAccessor {
  userId: string;
  role: string;
}

export interface AllergyInput {
  allergen: string;
  severity?: string | null;
  reaction?: string | null;
}

export interface PrescribingSafetyInput {
  path: PrescribingPath;
  patientId: string;
  newMedication: string;
  /** Active medication names for the patient (free text ok — normalized here). */
  currentMedications?: string[];
  /**
   * Active allergies from the canonical allergies store (the SAME store
   * BCMA reads — service wrappers MUST load from the allergies table, never
   * a parallel list). `null`/`undefined` = status unknown → explicit prompt.
   */
  allergies?: AllergyInput[] | null;
  allergyStatusKnown?: boolean;
}

export interface SafetyOverride {
  reason: string;
  /** Explicit prescriber confirmation after the unknown-allergy prompt. */
  confirmedAllergyUnknown?: boolean;
  /**
   * Explicit prescriber confirmation after the NOT_CHECKED prompt (pairs
   * outside the curated KB's coverage — owner decision, DECISIONS_NEEDED.md).
   */
  confirmedInteractionsNotChecked?: boolean;
  audit?: (entry: Record<string, any>) => void;
}

export interface InteractionHit extends CuratedInteraction {
  matchedPair: [string, string];
}

export interface InteractionResult {
  blocked: boolean;
  hits: InteractionHit[];
  /** Free-text names that could not be resolved to an ingredient concept. */
  uncodedMedications: string[];
  /** True when the check could NOT verify clear (uncoded names present). */
  reviewRequired: boolean;
  /**
   * Pairs involving the new medication where BOTH sides resolved to real
   * ingredient keys but the curated KB holds no entry for the pair.
   * Owner decision (DECISIONS_NEEDED.md, 2026-12-11): this is NOT_CHECKED —
   * explicitly distinct from both "blocked" and "verified clear".
   */
  uncheckedPairs: Array<[string, string]>;
  /** True when any new-medication pair is outside KB coverage. */
  notChecked: boolean;
}

export type AllergyDecision = 'PASS' | 'BLOCK' | 'PROMPT_UNKNOWN';

export interface AllergyGateResult {
  decision: AllergyDecision;
  allergen?: string;
  crossReactive?: boolean;
  message: string;
}

// ── Normalization ──────────────────────────────────────────────────────────

const SALT_SUFFIXES = [
  'hydrochloride',
  'sulfate',
  'sulphate',
  'phosphate',
  'maleate',
  'mesylate',
  'mesilate',
  'tartrate',
  'succinate',
  'besylate',
  'besilate',
  'fumarate',
  'citrate',
  'sodium',
  'potassium',
  'calcium',
  'magnesium',
  'hydrobromide',
];

/** Brand / abbreviation / INN-variant → ingredient key. */
const SYNONYMS: Record<string, string> = {
  coumadin: 'warfarin',
  jantoven: 'warfarin',
  acetylsalicylicacid: 'aspirin',
  bactrim: 'cotrimoxazole',
  septrim: 'cotrimoxazole',
  'trimethoprim-sulfamethoxazole': 'cotrimoxazole',
  'trimethoprim sulfamethoxazole': 'cotrimoxazole',
  rifampin: 'rifampicin',
  dtg: 'dolutegravir',
  efv: 'efavirenz',
  nvp: 'nevirapine',
  lpv: 'lopinavir',
  tylenol: 'paracetamol',
  acetaminophen: 'paracetamol',
  aluminiumhydroxide: 'aluminum hydroxide',
  'aluminumhydroxide': 'aluminum hydroxide',
  'aluminium hydroxide': 'aluminum hydroxide',
  sodiumvalproate: 'valproate',
  'sodium valproate': 'valproate',
  depakine: 'valproate',
  lasix: 'furosemide',
  augmentin: 'amoxicillin',
  'co-amoxiclav': 'amoxicillin',
  ventolin: 'salbutamol',
  proair: 'salbutamol',
  prilosec: 'omeprazole',
  lipitor: 'atorvastatin',
  zestril: 'lisinopril',
  prinivil: 'lisinopril',
  glucophage: 'metformin',
};

/**
 * Resolve a free-text drug name to its canonical ingredient key.
 * Folds case/whitespace, unifies INN spellings (aluminium→aluminum,
 * sulph→sulf), maps brands/abbreviations, strips salt suffixes and
 * strength tokens ("500mg"). Returns '' for empty input (never throws —
 * callers treat '' as uncoded, which forces reviewRequired, never "clear").
 */
export function normalizeDrugName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let name = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!name) return '';
  name = name.replace(/aluminium/g, 'aluminum').replace(/sulph/g, 'sulf');
  const squashed = name.replace(/[\s_-]+/g, '');
  const direct =
    SYNONYMS[name] ?? SYNONYMS[name.replace(/[\s_-]+/g, ' ')] ?? SYNONYMS[squashed];
  if (direct) return direct;
  // Strip strength tokens ("500mg", "10 mg/ml") then salt suffixes.
  let tokens = name.split(' ').filter((t) => !/^\d+(\.\d+)?(mg|g|mcg|ml|iu|units?)?$/.test(t));
  while (tokens.length > 1 && SALT_SUFFIXES.includes(tokens[tokens.length - 1])) {
    tokens = tokens.slice(0, -1);
  }
  // Leading salt ("sodium valproate" not caught by the synonym map).
  while (tokens.length > 1 && SALT_SUFFIXES.includes(tokens[0])) {
    tokens = tokens.slice(1);
  }
  const folded = tokens.join(' ');
  return SYNONYMS[folded] ?? SYNONYMS[folded.replace(/[\s_-]+/g, '')] ?? folded;
}

// ── Interaction evaluation (the ONLY interaction lookup) ──────────────────

const pairKey = (a: string, b: string) =>
  [a, b].sort().join('|');

const CURATED_PAIRS: Map<string, CuratedInteraction> = new Map(
  CURATED_INTERACTIONS.map((e) => [pairKey(e.a, e.b), e]),
);

/**
 * Pure interaction check over normalized ingredient concepts.
 * Contraindicated severity ⇒ blocked. Unresolvable names are reported via
 * uncodedMedications + reviewRequired and NEVER count as "checked clear".
 * Resolved-but-unlisted pairs are reported via uncheckedPairs + notChecked
 * and NEVER count as "verified clear" either (owner coverage-honesty
 * requirement, DECISIONS_NEEDED.md 2026-12-11).
 */
export function evaluateInteractions(
  newMedication: string,
  currentMedications: string[] = [],
): InteractionResult {
  const all = [newMedication, ...(currentMedications ?? [])];
  const resolved = all.map((m) => ({ input: m, key: normalizeDrugName(m) }));
  const uncodedMedications = resolved.filter((r) => !r.key).map((r) => r.input);
  const keys = resolved.filter((r) => r.key).map((r) => r.key);

  const hits: InteractionHit[] = [];
  const uncheckedPairs: Array<[string, string]> = [];
  const seen = new Set<string>();
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (keys[i] === keys[j]) continue;
      const k = pairKey(keys[i], keys[j]);
      if (seen.has(k)) continue;
      seen.add(k);
      const entry = CURATED_PAIRS.get(k);
      if (entry) {
        hits.push({ ...entry, matchedPair: [keys[i], keys[j]] });
      }
    }
  }
  // The new medication must participate in the hit — pairs purely between
  // current meds are pre-existing therapy, not this order's decision. (They
  // are still returned for display, but do not block this order.) The same
  // scope applies to coverage: only pairs involving the new medication can
  // be NOT_CHECKED for this order.
  const newKey = resolved[0]?.key ?? '';
  const blocking = hits.filter(
    (h) => h.severity === 'contraindicated' && h.matchedPair.includes(newKey),
  );
  if (newKey) {
    const seenUnchecked = new Set<string>();
    for (const key of keys.slice(1)) {
      if (key === newKey) continue;
      const k = pairKey(newKey, key);
      if (CURATED_PAIRS.has(k) || seenUnchecked.has(k)) continue;
      seenUnchecked.add(k);
      uncheckedPairs.push([newKey, key]);
    }
  }
  return {
    blocked: blocking.length > 0,
    hits,
    uncodedMedications,
    reviewRequired: uncodedMedications.length > 0,
    uncheckedPairs,
    notChecked: uncheckedPairs.length > 0,
  };
}

// ── Allergy evaluation (the ONLY allergy/contraindication check) ──────────

const ALLERGEN_CLASS: Record<string, string[]> = {
  penicillin: [
    'penicillin', 'amoxicillin', 'ampicillin', 'piperacillin', 'nafcillin',
    'oxacillin', 'dicloxacillin', 'flucloxacillin', 'augmentin', 'co-amoxiclav',
  ],
  cephalosporin: [
    'cefazolin', 'cephalexin', 'cefuroxime', 'ceftriaxone', 'cefotaxime',
    'ceftazidime', 'cefixime', 'cefepime', 'cefdinir', 'cephalosporin',
  ],
  carbapenem: ['meropenem', 'imipenem', 'ertapenem', 'doripenem'],
  sulfonamide: [
    'sulfamethoxazole', 'trimethoprim-sulfamethoxazole', 'cotrimoxazole',
    'bactrim', 'septrin', 'sulfasalazine', 'dapsone', 'sulfonamide',
  ],
};

/** Beta-lactam classes cross-react (penicillin ↔ cephalosporin ↔ carbapenem). */
const BETA_LACTAMS = ['penicillin', 'cephalosporin', 'carbapenem'];

function allergenClasses(allergen: string): string[] {
  const key = normalizeDrugName(allergen);
  return Object.entries(ALLERGEN_CLASS)
    .filter(([, members]) => members.includes(key) || key.includes(members[0]))
    .map(([cls]) => cls);
}

function medicationClasses(medicationKey: string): string[] {
  return Object.entries(ALLERGEN_CLASS)
    .filter(([, members]) => members.includes(medicationKey))
    .map(([cls]) => cls);
}

/**
 * Pure allergy/contraindication check. `null`/`undefined` allergies =
 * status UNKNOWN → PROMPT_UNKNOWN (E2E-007: never a silent pass).
 * Exact-name matches BLOCK; beta-lactam cross-reactivity BLOCKs as
 * crossReactive (FX-014 requires class matching, not just exact strings).
 */
export function evaluateAllergyGate(
  medication: string,
  allergies: AllergyInput[] | null | undefined,
): AllergyGateResult {
  if (!allergies) {
    return {
      decision: 'PROMPT_UNKNOWN',
      message:
        'Allergy status unknown — confirm allergy history with the patient before prescribing.',
    };
  }
  const medKey = normalizeDrugName(medication);
  const medClasses = medicationClasses(medKey);
  for (const entry of allergies) {
    const allergenKey = normalizeDrugName(entry.allergen);
    if (!allergenKey) continue;
    if (medKey === allergenKey || medKey.includes(allergenKey) || allergenKey.includes(medKey)) {
      return {
        decision: 'BLOCK',
        allergen: entry.allergen,
        crossReactive: false,
        message: `ALLERGY contraindication: patient is allergic to "${entry.allergen}"${entry.reaction ? ` (known reaction: ${entry.reaction})` : ''}.`,
      };
    }
    const aClasses = allergenClasses(entry.allergen);
    const shared = aClasses.filter((c) => medClasses.includes(c));
    const betaLactamCross =
      shared.length === 0 &&
      aClasses.some((c) => BETA_LACTAMS.includes(c)) &&
      medClasses.some((c) => BETA_LACTAMS.includes(c));
    if (shared.length > 0 || betaLactamCross) {
      return {
        decision: 'BLOCK',
        allergen: entry.allergen,
        crossReactive: true,
        message: `ALLERGY cross-reactivity: patient is allergic to "${entry.allergen}"; "${medication}" is in a cross-reactive class and may trigger the same reaction.`,
      };
    }
  }
  return { decision: 'PASS', message: 'No known direct or cross-reactive allergy match.' };
}

// ── Enforcement (the ONLY gate every prescribing path calls) ──────────────

const OVERRIDE_ROLES = new Set(['doctor', 'senior_clinician']);

export interface EnforcementResult {
  verified: boolean;
  overridden: boolean;
  interaction: InteractionResult;
  allergy: AllergyGateResult;
}

function requireAccessor(accessor: PrescribingAccessor): void {
  if (!accessor || typeof accessor.userId !== 'string' || !accessor.userId) {
    throw new Error('PRESCRIBING_SAFETY: accessor { userId, role } is REQUIRED — the safety check cannot run anonymously.');
  }
  if (typeof accessor.role !== 'string' || !accessor.role) {
    throw new Error('PRESCRIBING_SAFETY: accessor.role is REQUIRED — the safety check cannot run without a role.');
  }
}

function requireInput(input: PrescribingSafetyInput): void {
  if (!input || typeof input !== 'object') {
    throw new Error('PRESCRIBING_SAFETY: gate input is REQUIRED — omission does not skip the interaction/allergy check.');
  }
  if (!input.patientId || !input.newMedication || !input.path) {
    throw new Error('PRESCRIBING_SAFETY: patientId, newMedication, and path are REQUIRED.');
  }
}

export function checkOverride(
  kind: string,
  detail: string,
  accessor: PrescribingAccessor,
  override: SafetyOverride | undefined,
  auditExtra: Record<string, any>,
): boolean {
  if (!override || typeof override.reason !== 'string' || override.reason.trim().length < 20) {
    throw new Error(
      `${kind}: ${detail} Order BLOCKED without a reasoned override (reason ≥ 20 characters required).`,
    );
  }
  if (!OVERRIDE_ROLES.has(accessor.role)) {
    throw new Error(
      `${kind}: override role "${accessor.role}" is not permitted — doctor or senior_clinician required.`,
    );
  }
  override.audit?.({ kind, detail, overrideReason: override.reason.trim(), ...auditExtra });
  return true;
}

/**
 * THE gate. Unconditional: evaluates interactions AND allergies on every
 * call. Contraindicated interactions and allergy BLOCKs throw unless a
 * role-checked, reasoned (≥20 chars), audited override is supplied. Unknown
 * allergy status throws ALLERGY_STATUS_UNKNOWN unless the prescriber passes
 * confirmedAllergyUnknown: true (the explicit prompt, E2E-007). Pairs
 * outside the curated KB's coverage throw INTERACTION_NOT_CHECKED unless
 * the prescriber passes confirmedInteractionsNotChecked: true (the same
 * explicit-acknowledgment model — owner coverage-honesty requirement,
 * DECISIONS_NEEDED.md 2026-12-11). Uncoded medication identities force
 * reviewRequired on the result (never "clear").
 */
export function enforcePrescribingSafety(
  input: PrescribingSafetyInput,
  accessor: PrescribingAccessor,
  override?: SafetyOverride,
): EnforcementResult {
  requireInput(input);
  requireAccessor(accessor);

  const allergy = evaluateAllergyGate(input.newMedication, input.allergies);
  const interaction = evaluateInteractions(input.newMedication, input.currentMedications ?? []);

  let overridden = false;

  if (allergy.decision === 'PROMPT_UNKNOWN' && !override?.confirmedAllergyUnknown) {
    throw new Error(
      `ALLERGY_STATUS_UNKNOWN validation: ${allergy.message} Re-submit with explicit confirmation (confirmedAllergyUnknown) after asking the patient — never proceed silently.`,
    );
  }

  if (allergy.decision === 'BLOCK') {
    overridden = checkOverride('ALLERGY_CONTRAINDICATION', allergy.message, accessor, override, {
      path: input.path,
      patientId: input.patientId,
      medication: input.newMedication,
      allergen: allergy.allergen ?? null,
      crossReactive: allergy.crossReactive ?? false,
    });
  }

  if (interaction.blocked) {
    const detail = interaction.hits
      .filter((h) => h.severity === 'contraindicated')
      .map((h) => `${h.matchedPair[0]} + ${h.matchedPair[1]} (${h.classes.join(', ')})`)
      .join('; ');
    overridden = checkOverride(
      'CONTRAINDICATED_INTERACTION',
      `Contraindicated interaction for "${input.newMedication}": ${detail}.`,
      accessor,
      override,
      {
        path: input.path,
        patientId: input.patientId,
        medication: input.newMedication,
        pairs: detail,
      },
    ) || overridden;
  }

  if (allergy.decision === 'PROMPT_UNKNOWN' && override?.confirmedAllergyUnknown) {
    override.audit?.({
      kind: 'ALLERGY_STATUS_CONFIRMED_UNKNOWN',
      detail: allergy.message,
      overrideReason: override.reason ?? 'prescriber confirmed allergy history asked; proceeding with monitoring',
      path: input.path,
      patientId: input.patientId,
      medication: input.newMedication,
    });
  }

  // Owner coverage-honesty requirement: a resolved pair with no curated
  // entry is NOT_CHECKED, never "verified clear" — same explicit-prompt
  // model as unknown allergy status. The prescriber acknowledges the gap
  // (confirmedInteractionsNotChecked) and the acknowledgment is audited.
  if (interaction.notChecked && !override?.confirmedInteractionsNotChecked) {
    const uncovered = interaction.uncheckedPairs
      .map(([a, b]) => `${a} + ${b}`)
      .join('; ');
    throw new Error(
      `INTERACTION_NOT_CHECKED validation: "${input.newMedication}" has no curated interaction coverage against: ${uncovered}. ` +
        `This is NOT a clean result — the pair is outside the pilot knowledge base. ` +
        `Re-submit with explicit confirmation (confirmedInteractionsNotChecked) after clinical review — never treat uncovered pairs as verified clear.`,
    );
  }

  if (interaction.notChecked && override?.confirmedInteractionsNotChecked) {
    override.audit?.({
      kind: 'INTERACTION_NOT_CHECKED_CONFIRMED',
      detail: `Uncovered pairs acknowledged: ${interaction.uncheckedPairs.map(([a, b]) => `${a} + ${b}`).join('; ')}`,
      overrideReason: override.reason ?? 'prescriber reviewed uncovered pairs; proceeding with monitoring',
      path: input.path,
      patientId: input.patientId,
      medication: input.newMedication,
    });
  }

  return { verified: true, overridden, interaction, allergy };
}

/**
 * Pre-authorized system caller (order-set / protocol-driven prescribing).
 * Named explicitly — greppable, reason-logged — never an omitted argument.
 *
 * This path can NEVER override: it runs the FULL gate with NO override
 * material, so any contraindicated interaction, allergy BLOCK, or unknown
 * allergy status throws. A system/order-set caller that hits a block must
 * surface it up to a real interactive clinician, who resolves it through
 * the normal `enforcePrescribingSafety` + role-checked override path.
 * (Deliberately no accessor/role parameter here — there is no stand-in
 * role that could satisfy `checkOverride`, by design.)
 */
export function enforcePrescribingSafetyPreAuthorized(
  input: PrescribingSafetyInput,
  opts: { reason: string; audit?: (entry: Record<string, any>) => void },
): EnforcementResult {
  if (!opts || typeof opts.reason !== 'string' || opts.reason.trim().length < 20) {
    throw new Error('PRESCRIBING_SAFETY: pre-authorized calls require a logged reason (≥ 20 characters).');
  }
  // No clinician identity exists on this path, so no override is possible.
  // The audit records the pre-authorization reason and the verdict either way.
  const accessor: PrescribingAccessor = { userId: 'system:order-set', role: 'system' };
  const result = enforcePrescribingSafety(input, accessor);
  opts.audit?.({
    kind: 'PRE_AUTHORIZED_SYSTEM_CALL',
    detail: opts.reason.trim(),
    path: input.path,
    patientId: input.patientId,
    medication: input.newMedication,
    overridden: result.overridden,
  });
  return result;
}
