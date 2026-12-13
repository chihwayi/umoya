import { SecureLocalStorage } from './secureLocalStorage';
import { matchAllergy } from './offlineInteractionCheck';

// R8 / O-004 — on-device allergy triage over a cached allergy list.
//
// The old version returned a boolean: a stale or corrupt cache with no
// name match read as "not blocked" — a silent all-clear from expired data.
// This module returns a verdict instead:
//
//   blocked — a cached active allergy matches the drug: do not prescribe.
//   clear   — the cache is FRESH and nothing matches: checked, none found.
//   unknown — no cache, an expired cache, or an unreadable cache: the check
//             could NOT run. The UI must say "could not check" and the
//             prescribing path must treat this as unverified (prompt /
//             re-sync), never as an all-clear.
//
// TTL follows the app's offline-cache ward-shift convention (see
// offlineCache.ts): one mechanism for "how old is too old", not a second
// bespoke expiry.

export const ALLERGY_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export type AllergyVerdict = 'blocked' | 'clear' | 'unknown';

export interface AllergyCheck {
  verdict: AllergyVerdict;
  reason: string;
}

interface CachedAllergy {
  allergen: string;
  severity: string;
  status: string;
}

const cacheKey = (patientId: string) => `allergies_v1_${patientId}`;

export async function cacheAllergies(
  patientId: string,
  allergies: CachedAllergy[],
): Promise<void> {
  await SecureLocalStorage.setItem(
    cacheKey(patientId),
    JSON.stringify({ allergies, at: Date.now() }),
  );
}

export async function checkAllergyBlock(
  patientId: string,
  drugName: string,
): Promise<AllergyCheck> {
  const raw = await SecureLocalStorage.getItem(cacheKey(patientId));

  if (!raw) {
    return {
      verdict: 'blocked',
      reason:
        'Allergy cache missing — connect to network and open the patient record first',
    };
  }

  let parsed: { allergies?: CachedAllergy[]; at?: number };
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      verdict: 'unknown',
      reason:
        'Allergy cache unreadable — could not check allergies; re-sync before prescribing',
    };
  }

  if (typeof parsed.at !== 'number' || Date.now() - parsed.at > ALLERGY_CACHE_TTL_MS) {
    return {
      verdict: 'unknown',
      reason:
        'Allergy cache expired — could not check allergies; re-sync before prescribing',
    };
  }

  const allergies = Array.isArray(parsed.allergies) ? parsed.allergies : [];

  // Same semantics as the server allergy gate (exact/includes, class,
  // beta-lactam cross-reactivity) — substring-only matching would clear
  // amoxicillin for a penicillin-allergic patient.
  const match = allergies
    .filter((a) => a.status === 'active')
    .map((a) => ({ entry: a, hit: matchAllergy(drugName, a.allergen) }))
    .find(({ hit }) => hit.matched);

  if (match) {
    const cross = match.hit.crossReactive ? ' (cross-reactive class)' : '';
    return {
      verdict: 'blocked',
      reason: `Patient has a ${match.entry.severity.toUpperCase()} allergy to ${match.entry.allergen}${cross}`,
    };
  }

  return { verdict: 'clear', reason: '' };
}
