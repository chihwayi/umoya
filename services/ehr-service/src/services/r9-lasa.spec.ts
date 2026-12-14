// R9 / UX-004 RED — LASA tall-man rendering + dispense check.
//
// Sources (cited in lasa.ts + CLINICAL_SOURCES.md): FDA Name
// Differentiation Project (fda.gov — hydrALAZINE/hydrOXYzine,
// predniSONE/prednisoLONE, DOBUTamine/DOPamine, glipiZIDE/glyBURIDE, ...)
// and the ISMP List of Confused Drug Names with Tall Man Letters.
// Fixed: toTallMan renders known LASA names distinctively; the dispense
// path blocks when the product being dispensed is a known confusion of
// the ordered drug (same-ingredient generic substitution still passes).
import { toTallMan, checkLasaMismatch, LASA_PAIRS } from './lasa';

describe('R9 UX-004 tall-man rendering', () => {
  it('renders FDA/ISMP tall-man forms for known LASA names', () => {
    expect(toTallMan('prednisone')).toBe('predniSONE');
    expect(toTallMan('Prednisolone')).toBe('prednisoLONE');
    expect(toTallMan('hydralazine')).toBe('hydrALAZINE');
    expect(toTallMan('hydroxyzine')).toBe('hydrOXYzine');
    expect(toTallMan('dopamine')).toBe('DOPamine');
    expect(toTallMan('dobutamine')).toBe('DOBUTamine');
  });

  it('leaves non-LASA names byte-identical (normalization is lookup-only)', () => {
    expect(toTallMan('amoxicillin')).toBe('amoxicillin');
    // Augmentin normalizes to amoxicillin (R4 table) but amoxicillin is not
    // LASA-listed, so the input renders unchanged — no invented rendering.
    expect(toTallMan('Augmentin')).toBe('Augmentin');
  });

  it('leaves unknown names unchanged (no invented rendering)', () => {
    expect(toTallMan('metformin')).toBe('metformin');
    expect(toTallMan('')).toBe('');
  });

  it('the curated set is non-empty and symmetric', () => {
    expect(Object.keys(LASA_PAIRS).length).toBeGreaterThan(10);
    for (const [key, entry] of Object.entries(LASA_PAIRS)) {
      for (const other of entry.confusedWith) {
        expect(LASA_PAIRS[other]?.confusedWith).toContain(key);
      }
    }
  });
});

describe('R9 UX-004 dispense mismatch check', () => {
  it('blocks dispensing a known confusion of the ordered drug', () => {
    const r = checkLasaMismatch('prednisone', 'prednisolone');
    expect(r.mismatch).toBe(true);
    expect(r.orderedTallMan).toBe('predniSONE');
    expect(r.dispensedTallMan).toBe('prednisoLONE');
  });

  it('blocks hydralazine/hydroxyzine confusion either direction', () => {
    expect(checkLasaMismatch('hydralazine', 'hydroxyzine').mismatch).toBe(true);
    expect(checkLasaMismatch('hydroxyzine', 'hydralazine').mismatch).toBe(true);
  });

  it('passes identical drugs', () => {
    expect(checkLasaMismatch('prednisone', 'prednisone').mismatch).toBe(false);
  });

  it('passes same-ingredient generic substitution (not a LASA event)', () => {
    // Coumadin -> warfarin normalizes to one key; warfarin is not LASA-listed.
    expect(checkLasaMismatch('Coumadin', 'warfarin').mismatch).toBe(false);
  });

  it('passes drug pairs with no known confusion (no claim beyond the list)', () => {
    const r = checkLasaMismatch('amoxicillin', 'paracetamol');
    expect(r.mismatch).toBe(false);
    expect(r.outcome).toBe('not-listed');
  });
});
