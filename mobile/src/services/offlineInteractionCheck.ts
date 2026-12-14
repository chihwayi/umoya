// R8 / O-007 — on-device interaction triage over the compact KB bundle.
//
// Ports the R4 server gate (services/ehr-service/src/services/
// prescribing-safety.ts: normalizeDrugName + evaluateInteractions) to run
// where the network does not reach. Same shape contract, same tri-state
// semantics:
//
//   blocked        — a curated contraindicated pair matched: do not co-prescribe.
//   notChecked     — resolved ingredients with NO curated entry for the pair:
//                    explicitly NOT a clear (owner coverage-honesty rule).
//   reviewRequired — a name that resolves to no ingredient concept: cannot be
//                    verified, never "clear".
//   verifiedClear  — every pair covered by the KB and none contraindicated.
//
// verifiedClear is true ONLY when all three risk flags are false. Callers
// (CdssService.checkInteractions offline fallback) surface notChecked /
// reviewRequired alongside any result — an uncovered pair must never render
// as an all-clear (O-004), and a stale bundle must abstain rather than
// evaluate old data (version handshake in cdss.ts).
//
// Normalizer tables (KB_SYNONYMS / KB_SALT_SUFFIXES) are a generation-time
// snapshot of the server tables — see compactInteractionKb.ts header.

import {
  COMPACT_INTERACTIONS,
  INTERACTION_KB_VERSION,
  KB_ALLERGEN_CLASSES,
  KB_BETA_LACTAMS,
  KB_SALT_SUFFIXES,
  KB_SYNONYMS,
  type CompactInteraction,
} from './compactInteractionKb';

export { INTERACTION_KB_VERSION };

export interface OfflineInteractionHit extends CompactInteraction {
  matchedPair: [string, string];
}

export interface OfflineInteractionVerdict {
  blocked: boolean;
  hits: OfflineInteractionHit[];
  uncodedMedications: string[];
  reviewRequired: boolean;
  uncheckedPairs: Array<[string, string]>;
  notChecked: boolean;
  verifiedClear: boolean;
  kbVersion: string;
}

/** Resolve a free-text drug name to its canonical ingredient key. */
export function normalizeDrugNameOffline(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let name = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!name) return '';
  name = name.replace(/aluminium/g, 'aluminum').replace(/sulph/g, 'sulf');
  const squashed = name.replace(/[\s_-]+/g, '');
  const direct =
    KB_SYNONYMS[name] ?? KB_SYNONYMS[name.replace(/[\s_-]+/g, ' ')] ?? KB_SYNONYMS[squashed];
  if (direct) return direct;
  let tokens = name.split(' ').filter((t) => !/^\d+(\.\d+)?(mg|g|mcg|ml|iu|units?)?$/.test(t));
  while (tokens.length > 1 && KB_SALT_SUFFIXES.includes(tokens[tokens.length - 1])) {
    tokens = tokens.slice(0, -1);
  }
  while (tokens.length > 1 && KB_SALT_SUFFIXES.includes(tokens[0])) {
    tokens = tokens.slice(1);
  }
  const folded = tokens.join(' ');
  return KB_SYNONYMS[folded] ?? KB_SYNONYMS[folded.replace(/[\s_-]+/g, '')] ?? folded;
}

const pairKey = (a: string, b: string) => [a, b].sort().join('|');

// ── Allergy matching (ports server evaluateAllergyGate) ────────────────────
// Exact/includes name match, then class match, then beta-lactam
// cross-reactivity (penicillin ↔ cephalosporin ↔ carbapenem). An on-device
// check that only matched identical strings would clear amoxicillin for a
// penicillin-allergic patient — a silent all-clear from a fresh cache.

function classesContaining(key: string): string[] {
  return Object.entries(KB_ALLERGEN_CLASSES)
    .filter(([, members]) => members.includes(key))
    .map(([cls]) => cls);
}

function allergenClasses(allergen: string): string[] {
  const key = normalizeDrugNameOffline(allergen);
  return Object.entries(KB_ALLERGEN_CLASSES)
    .filter(([, members]) => members.includes(key) || key.includes(members[0]))
    .map(([cls]) => cls);
}

export interface AllergyMatch {
  matched: boolean;
  crossReactive: boolean;
  allergen?: string;
}

export function matchAllergy(medication: string, allergen: string): AllergyMatch {
  const medKey = normalizeDrugNameOffline(medication);
  const allergenKey = normalizeDrugNameOffline(allergen);
  if (!medKey || !allergenKey) return { matched: false, crossReactive: false };
  if (medKey === allergenKey || medKey.includes(allergenKey) || allergenKey.includes(medKey)) {
    return { matched: true, crossReactive: false, allergen };
  }
  const medClasses = classesContaining(medKey);
  const aClasses = allergenClasses(allergen);
  const shared = aClasses.filter((c) => medClasses.includes(c));
  const betaLactamCross =
    shared.length === 0 &&
    aClasses.some((c) => KB_BETA_LACTAMS.includes(c)) &&
    medClasses.some((c) => KB_BETA_LACTAMS.includes(c));
  if (shared.length > 0 || betaLactamCross) {
    return { matched: true, crossReactive: true, allergen };
  }
  return { matched: false, crossReactive: false };
}

const COMPACT_PAIRS: Map<string, CompactInteraction> = new Map(
  COMPACT_INTERACTIONS.map((e) => [pairKey(e.a, e.b), e]),
);

export function evaluateOfflineInteractions(drugNames: string[]): OfflineInteractionVerdict {
  const all = [...(drugNames ?? [])];
  const resolved = all.map((m) => ({ input: m, key: normalizeDrugNameOffline(m) }));
  const uncodedMedications = resolved.filter((r) => !r.key).map((r) => r.input);
  const keys = resolved.filter((r) => r.key).map((r) => r.key);

  const hits: OfflineInteractionHit[] = [];
  const uncheckedPairs: Array<[string, string]> = [];
  const seen = new Set<string>();
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (keys[i] === keys[j]) continue;
      const k = pairKey(keys[i], keys[j]);
      if (seen.has(k)) continue;
      seen.add(k);
      const entry = COMPACT_PAIRS.get(k);
      if (entry) {
        hits.push({ ...entry, matchedPair: [keys[i], keys[j]] });
      }
    }
  }
  const newKey = resolved[0]?.key ?? '';
  const blocked = hits.some(
    (h) => h.severity === 'contraindicated' && h.matchedPair.includes(newKey),
  );
  let notChecked = false;
  if (newKey) {
    const seenUnchecked = new Set<string>();
    for (const key of keys.slice(1)) {
      if (key === newKey) continue;
      const k = pairKey(newKey, key);
      if (COMPACT_PAIRS.has(k) || seenUnchecked.has(k)) continue;
      seenUnchecked.add(k);
      uncheckedPairs.push([newKey, key]);
    }
    notChecked = uncheckedPairs.length > 0;
  }
  const reviewRequired = uncodedMedications.length > 0;
  return {
    blocked,
    hits,
    uncodedMedications,
    reviewRequired,
    uncheckedPairs,
    notChecked,
    verifiedClear: !blocked && !notChecked && !reviewRequired,
    kbVersion: INTERACTION_KB_VERSION,
  };
}
