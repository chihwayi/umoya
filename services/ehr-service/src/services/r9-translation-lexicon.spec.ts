// R9 / P-006 — clinical translation lexicon CI gate.
//
// Dosing-related and clinical keys must exist in every supported locale:
// with `fallbackLng: 'en'` a missing key renders English SILENTLY, and on a
// dosing/medication screen that silent fallback (or a machine-translated
// guess) is a medication-safety issue, not a cosmetic one. The gate also
// pins that no clinical value is an unreviewed copy of the English source
// (unit symbols excepted) and that the PHQ-9/GAD-7 nd/zu/sn instruments
// parse with intact response scales.
//
// Native-speaker correctness itself is NOT self-certified here: suspect
// renderings are recorded in remediation/NEEDS_CLINICAL_REVIEW.md with
// CLINICAL_REVIEWER: PENDING. This gate only proves completeness, so a
// missing key or a new silent-English value fails the build instead of
// reaching a patient screen.
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

const REPO_ROOT = join(__dirname, '..', '..', '..', '..');
const MOBILE_LOCALES = join(REPO_ROOT, 'mobile', 'src', 'i18n', 'locales');
const FRONTEND_LOCALES = join(REPO_ROOT, 'ehr-frontend', 'src', 'i18n', 'locales');
const SCREENING = join(REPO_ROOT, 'services', 'cdss-service', 'data', 'screening_tools');

const LOCALES = ['en', 'fr', 'pt', 'sw', 'sn', 'zu', 'nd', 'af'];
const DOSING_LOCALES = ['nd', 'zu', 'sn'];

// Sections whose keys touch dosing, medication, adherence, or consent.
const CLINICAL_SECTIONS = new Set([
  'clinical', 'meds', 'adherence', 'drug_sub', 'education', 'postVisit',
  'ai_orders', 'escalation', 'labs', 'ai',
]);

function loadJson(path: string): any {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function leaves(obj: unknown, prefix = ''): Array<[string, string]> {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    return [[prefix, String(obj ?? '')]];
  }
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) => leaves(v, prefix ? `${prefix}.${k}` : k));
}

describe('R9 P-006 mobile lexicon: dosing/clinical keys exist in every locale', () => {
  const en = new Map(leaves(loadJson(join(MOBILE_LOCALES, 'en.json'))));

  // Reviewed allowance (2026-12-14): these 4 NAV labels have no nd/zu/sn
  // (or fr/pt/sw/af) translation yet, so they render English via
  // fallbackLng. Non-clinical nav labels — accepted as a cosmetic gap, NOT
  // as a pattern: the match below is EXACT, so any new missing key, or a
  // translator adding these four, must update this list deliberately.
  // Dosing/clinical keys may never appear here.
  const KNOWN_MISSING_NAV_KEYS = [
    'nav.dischargeDocuments',
    'nav.payBill',
    'nav.queueStatus',
    'nav.referrals',
  ];

  // All 8 supported locales (LanguageService.SUPPORTED_LANGUAGES): a key
  // missing anywhere is a silent English render on some patient's phone.
  it.each(LOCALES.filter((l) => l !== 'en'))('locale %s has every English key (no silent English fallback)', (locale) => {
    const got = new Map(leaves(loadJson(join(MOBILE_LOCALES, `${locale}.json`))));
    const missing = [...en.keys()].filter((k) => !got.has(k)).sort();
    expect(missing).toEqual(KNOWN_MISSING_NAV_KEYS);
  });

  it.each(DOSING_LOCALES)('locale %s translates every clinical/dosing value (no unreviewed English copy)', (locale) => {
    const got = new Map(leaves(loadJson(join(MOBILE_LOCALES, `${locale}.json`))));
    // Unit symbols and pure codes are legitimately identical across
    // languages; anything else identical to English is an untranslated
    // value hiding behind the fallback and must be reviewed, not shipped.
    const UNIT_IDENTICAL = new Set(['SpO₂ (%)']);
    const suspects: string[] = [];
    for (const [key, enValue] of en) {
      if (!CLINICAL_SECTIONS.has(key.split('.')[0])) continue;
      const value = got.get(key) ?? '';
      if (!value.trim()) {
        suspects.push(`${key} (EMPTY)`);
      } else if (value === enValue && !UNIT_IDENTICAL.has(value)) {
        suspects.push(`${key} (identical to English: ${JSON.stringify(value)})`);
      }
    }
    expect(suspects).toEqual([]);
  });

  it('dosing sections are fully translated in nd/zu/sn', () => {
    const bad: string[] = [];
    for (const locale of DOSING_LOCALES) {
      const got = new Map(leaves(loadJson(join(MOBILE_LOCALES, `${locale}.json`))));
      const dosingKeys = [...en.keys()].filter((k) =>
        ['meds', 'adherence', 'drug_sub'].includes(k.split('.')[0]),
      );
      expect(dosingKeys.length).toBeGreaterThan(0);
      for (const key of dosingKeys) {
        if (String(got.get(key) ?? '').trim().length === 0) bad.push(`${locale}:${key}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('R9 P-006 frontend lexicon: parity with English', () => {
  const en = new Map(leaves(loadJson(join(FRONTEND_LOCALES, 'en.json'))));

  it.each(LOCALES.filter((l) => l !== 'en'))('locale %s has every English key', (locale) => {
    const got = new Map(leaves(loadJson(join(FRONTEND_LOCALES, `${locale}.json`))));
    const missing = [...en.keys()].filter((k) => !got.has(k));
    expect(missing).toEqual([]);
  });
});

describe('R9 P-006 screening instruments: nd/zu/sn parse with intact scales', () => {
  it.each(['phq9', 'gad7'])('%s has complete nd/zu/sn instruments', (tool) => {
    for (const locale of DOSING_LOCALES) {
      const path = join(SCREENING, `${tool}_${locale}.json`);
      expect(existsSync(path)).toBe(true);
      const doc = loadJson(path);
      expect(doc.language_code).toBe(locale);
      const values = (doc.response_options ?? []).map((o: any) => o.value);
      expect(values).toEqual([0, 1, 2, 3]);
      const questions = doc.questions ?? [];
      expect(questions.length).toBeGreaterThan(0);
      for (const q of questions) {
        expect(String(q.text ?? '').trim().length).toBeGreaterThan(0);
      }
    }
  });
});
