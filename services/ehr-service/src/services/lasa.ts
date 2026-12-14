// R9 / UX-004 — look-alike/sound-alike (LASA) tripwire + tall-man rendering.
//
// SOURCE (not invented): tall-man forms below are the FDA Name
// Differentiation Project renderings
// (https://www.fda.gov/drugs/medication-errors-related-cder-regulated-drug-products/fda-name-differentiation-project)
// cross-checked against the ISMP List of Confused Drug Names with Tall Man
// Letters. Only pairs attested in those lists are included; anything else is
// explicitly NOT claimed (checkLasaMismatch returns 'not-listed', never a
// clear). Recorded in remediation/CLINICAL_SOURCES.md; list expansion and
// pilot-formulary coverage need named pharmacist sign-off
// (remediation/NEEDS_CLINICAL_REVIEW.md).
//
// Design: name matching reuses R4's normalizeDrugName (one normalizer, not a
// second folding scheme) so brands/salts resolve exactly as the interaction
// gate sees them. Rendering is lookup-only: unknown names return byte-identical.

import { normalizeDrugName } from './prescribing-safety';

export interface LasaEntry {
  /** FDA/ISMP tall-man rendering. */
  tallMan: string;
  /** Normalized keys this drug is confused with (symmetric). */
  confusedWith: string[];
}

const pair = (
  tallMan: string,
  confusedWith: string[],
): LasaEntry => ({ tallMan, confusedWith });

// Normalized generic key -> entry. confusedWith is symmetric by construction
// (enforced by r9-lasa.spec.ts).
export const LASA_PAIRS: Record<string, LasaEntry> = {
  hydralazine: pair('hydrALAZINE', ['hydroxyzine', 'hydromorphone']),
  hydroxyzine: pair('hydrOXYzine', ['hydralazine', 'hydromorphone']),
  hydromorphone: pair('HYDROmorphone', ['hydralazine', 'hydroxyzine']),
  prednisone: pair('predniSONE', ['prednisolone']),
  prednisolone: pair('prednisoLONE', ['prednisone']),
  dobutamine: pair('DOBUTamine', ['dopamine']),
  dopamine: pair('DOPamine', ['dobutamine']),
  glipizide: pair('glipiZIDE', ['glyburide']),
  glyburide: pair('glyBURIDE', ['glipizide']),
  vinblastine: pair('vinBLAStine', ['vincristine']),
  vincristine: pair('vinCRIStine', ['vinblastine']),
  tolazamide: pair('TOLAZamide', ['tolbutamide']),
  tolbutamide: pair('TOLBUTamide', ['tolazamide']),
  sulfadiazine: pair('sulfADIAZINE', ['sulfisoxazole']),
  sulfisoxazole: pair('sulfiSOXAZOLE', ['sulfadiazine']),
  nicardipine: pair('niCARdipine', ['nifedipine']),
  nifedipine: pair('NIFEdipine', ['nicardipine']),
  methylprednisolone: pair('methylPREDNISolone', ['methyltestosterone']),
  methyltestosterone: pair('methylTESTOSTERone', ['methylprednisolone']),
  risperidone: pair('risperiDONE', ['ropinirole']),
  ropinirole: pair('rOPINIRole', ['risperidone']),
};

/**
 * Render a drug name in tall-man lettering when it is a known LASA member;
 * otherwise return the input byte-identical (never invent a rendering).
 */
export function toTallMan(name: unknown): string {
  if (typeof name !== 'string' || !name) return typeof name === 'string' ? name : '';
  const key = normalizeDrugName(name);
  return LASA_PAIRS[key]?.tallMan ?? name;
}

export interface LasaCheck {
  mismatch: boolean;
  orderedKey: string;
  dispensedKey: string;
  orderedTallMan: string;
  dispensedTallMan: string;
  /** 'confused-pair' | 'same-drug' | 'not-listed' — never a silent clear. */
  outcome: 'confused-pair' | 'same-drug' | 'not-listed';
  message: string;
}

/**
 * Dispense-time tripwire: ordered vs actually-dispensed product. Blocks only
 * on a KNOWN confused pair (same normalized key passes, so legitimate generic
 * substitution is unaffected). Anything outside the list is 'not-listed' —
 * an explicit non-claim, not an all-clear.
 */
export function checkLasaMismatch(ordered: unknown, dispensed: unknown): LasaCheck {
  const orderedKey = normalizeDrugName(ordered);
  const dispensedKey = normalizeDrugName(dispensed);
  const orderedTallMan =
    typeof ordered === 'string' && ordered ? (LASA_PAIRS[orderedKey]?.tallMan ?? ordered) : '';
  const dispensedTallMan =
    typeof dispensed === 'string' && dispensed ? (LASA_PAIRS[dispensedKey]?.tallMan ?? dispensed) : '';
  const base = { orderedKey, dispensedKey, orderedTallMan, dispensedTallMan };
  if (orderedKey && orderedKey === dispensedKey) {
    return { ...base, mismatch: false, outcome: 'same-drug', message: '' };
  }
  const confused =
    (orderedKey && LASA_PAIRS[orderedKey]?.confusedWith.includes(dispensedKey)) ||
    (dispensedKey && LASA_PAIRS[dispensedKey]?.confusedWith.includes(orderedKey));
  if (confused) {
    return {
      ...base,
      mismatch: true,
      outcome: 'confused-pair',
      message:
        `LASA mismatch: ordered "${orderedTallMan}" but dispensing "${dispensedTallMan}" — ` +
        `known look-alike/sound-alike pair. Verify against the prescription before proceeding.`,
    };
  }
  return { ...base, mismatch: false, outcome: 'not-listed', message: '' };
}
