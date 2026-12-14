# NEEDS CLINICAL REVIEW (remediation human gate)

Per remediation prompt §0 rule 4 and §8 exit criteria: clinical content that
could not be sourced to an authoritative reference, and the behaviour below,
must be reviewed by a named clinician/pharmacist BEFORE the real-patient-pilot
gate opens. The implementer does not self-certify.

## R4 — Interaction gold set + curated table (FX-013)

- What: `services/ehr-service/src/config/curated-interactions.ts`
  (interim v`r4.0-interim`) and the rebuilt gold set inside
  `services/ehr-service/src/services/r4-interaction-allergy-gate.spec.ts`
  (contraindicated sensitivity gate ≥ 0.95, cornerstone pairs named).
- Sources used: WHO consolidated HIV guidelines (2024) §DTG/rifampicin,
  BNF/Stockley's interaction monographs, CredibleMeds QT lists, national
  TB/HIV co-treatment guidance (cited per entry in `source`).
- Needed: named clinician/pharmacist reviews the pair list, severity grades,
  and management strings; extends the gold set; signs off in the spec's
  `CLINICAL_REVIEWER` field.
- Status: PENDING — no reviewer yet. Do not open the pilot gate.

## R4 — Allergy-gate behaviour (FX-014)

- What: empty `allergies` table = UNKNOWN status → explicit prescriber prompt
  (never silent pass); beta-lactam cross-reactivity blocks; override policy
  (doctor/senior_clinician, reasoned, audited).
- Needed: confirm the unknown-status prompt wording and the override role set
  match local clinical governance (e.g. whether pharmacists may override at
  dispense, whether wrong-patient/wrong-drug overrides must be forbidden
  outright as in R3's residual).
- Status: PENDING.

## R4 — Offline replay without prescriber role (FX-013/FX-023)

- What: offline-captured prescription ops that lack a recorded prescriber
  role fail closed at replay (terminal rejection surfaced to clinician).
- Needed: confirm the client change (record prescriber role at capture) and,
  per FX-023, whether to bundle a compact critical-interaction base on-device
  for high-risk offline prescribing.
- Status: PENDING (product + clinical input).

## R5 — Max-daily-dose table + hepatic fractions (FX-015)

- What: `MAX_DAILY_DOSE_MG` in `services/cdss-service/dosing_calculator.py`
  and the Child-Pugh A/B/C dose fractions (B/C: 50% + warning) in
  `recommend_dosing`.
- Sources used: BNF 87 (2024) monograph maxima, SPC ranges, ASHP/IDSA 2020
  (vancomycin bands), Pugh et al. 1973 (classes). Fractions are conservative
  operational defaults, NOT drug-specific guidance.
- Needed: named pharmacist verifies every cap and fraction before pilot;
  confirms the weight (300 kg) and creatinine (30 mg/dL) reject gates.
- Status: PENDING.

## R5 — Post-DTG-failure switch pathway (FX-016)

- What: after confirmed INSTI failure the service routes to specialist +
  resistance test instead of a hardcoded regimen — WHO 2021 does not
  standardize the exact DTG-failure switch backbone.
- Needed: named clinician confirms the referral wording and the DTG 50 mg
  BID-with-rifampicin output; confirms pregnancy LPV/r retention vs current
  WHO DTG-in-pregnancy preference for this setting.
- Status: PENDING.

## R5 — Mortality + CVD validation gates (FX-017, FX-027)

- What: the mortality composite and the Framingham ATP III estimate ship
  explicitly UNVALIDATED (no probability emitted; disclaimers on every
  output). Any future validated claim needs documented validation
  (AUROC/calibration/Brier) against nameable data, per the prompt's
  prefer-withdrawing-a-false-claim rule.
- Needed: named clinician confirms the completeness floor, the ICU-table
  definition, and the CVD insufficient-data behaviour before pilot.
- Status: PENDING.

## R5 — Licensed content reuse clearance (FX-015/016/027)

- What: equations and thresholds above are re-expressed from the cited
  publications (not copied text/tables); BNF maxima are paraphrased values.
- Needed: confirm with UMB/legal that re-expressed clinical equations and
  paraphrased dose maxima are cleared for this deployment (same class of
  question as R4's interaction-KB licensing in DECISIONS_NEEDED.md).
- Status: PENDING — flag, do not guess.

## R6 — Free-text scrubber recall target + default-drop (FX-020)

- What: `services/ehr-service/src/services/r6-deidentify.spec.ts` seeds
  synthetic PHI across all 18 Safe Harbor categories and floors measured
  scrubber recall at 0.95 (currently 22/22 = 1.000). Free-text export is
  SUSPENDED (dropped) by default; `scrub` is explicit opt-in per call.
- Needed: named reviewer/owner confirms (a) the 0.95 floor is the agreed
  target for pilot, (b) the seeded battery adequately represents real
  clinical-note PHI (shorthand, local names, mixed languages), and
  (c) any future switch of a real export path from `drop` to `scrub` gets
  fresh sign-off. Until then, `drop` stays the default.
- Status: PENDING — no reviewer yet. Do not open the pilot gate.

## R6 — VigiBase relabel: manual-VigiFlow-entry register (FX-020/RES-006)

- What: `GET research/adverse-events/export-vigibase` no longer claims a
  VigiBase/E2B submission and never sets `vigibase_exported`. It returns
  the pending register explicitly labelled for MANUAL VigiFlow entry
  (`vigibase_submitted: false`). No MedDRA coding, no WHO-UMC causality
  categories, no E2B(R3) XML — none is implemented.
- Needed: named pharmacist/clinician confirms the manual-entry workflow is
  acceptable for pilot pharmacovigilance, and that the register extract
  cannot be mistaken for a submitted ICSR batch. If real E2B is ever
  pursued, it needs schema validation + credentials (DECISIONS_NEEDED.md).
- Status: PENDING — no reviewer yet. Do not open the pilot gate.

## R9 — LASA pair list scope + wearable ranges (UX-004, P-008)

- What: `services/lasa.ts` embeds 21 tall-man pairs attested in the FDA
  Name Differentiation Project / ISMP confused-names list (sources in
  CLINICAL_SOURCES.md). Pairs outside the list return 'not-listed' (an
  explicit non-claim). Wearable `flagReading` ranges are standard adult
  intervals, uncited.
- Needed: named pharmacist confirms (a) the 21 pairs suffice for the
  pilot formulary (or names the missing ones — do NOT guess additions),
  (b) the wearable ranges are clinically appropriate, (c) the
  'not-listed' non-claim wording is acceptable for pilot.
- Status: PENDING — no reviewer yet. Do not open the pilot gate.

## R9 — nd/zu/sn clinical vocabulary review (P-006)

- What: static clinical strings in `mobile/src/i18n/locales/{nd,zu,sn}.json`,
  `ehr-frontend/src/i18n/locales/{nd,zu,sn}.json`, and the PHQ-9/GAD-7
  `services/cdss-service/data/screening_tools/*_{nd,zu,sn}.json` instruments.
  Automated audit (2026-12-14, non-speaker — structural only, NOT a clinical
  sign-off) found structural completeness plus the suspect renderings below.
  Dosing frequency/unit strings ("once daily", "at night", "mg", schedules)
  do NOT live in the locale system at all — they render from prescription
  data or LLM-generated text — so no locale gate can cover them; the
  FIX_PLAN-cited live-round-trip failure ("night" → "once daily") belongs
  to that uncovered path.
- Structural state (gated in
  `services/ehr-service/src/services/r9-translation-lexicon.spec.ts`):
  deep key parity holds except 4 non-clinical mobile nav keys
  (`nav.queueStatus`, `nav.payBill`, `nav.dischargeDocuments`,
  `nav.referrals`) missing in every non-en locale — exact-matched in the
  spec as a reviewed allowance, any change fails the build. No empty
  values. The only clinical value identical to English is the unit symbol
  `SpO₂ (%)`. All 12 screening instruments parse with intact 0–3 response
  scales and non-empty items.
- Suspect renderings (flagged by dictionary/structure, NOT verified —
  do not "fix" by guessing; a native speaker confirms or replaces each):
  | # | Location | Value | Concern |
  |---|----------|-------|---------|
  | 1 | mobile nd/zu `clinical.temp` | "Imvula (°C)" | imvula = rain; temperature/fever confusion suspected. ehr-frontend uses "Ubushisa" — the two surfaces disagree. |
  | 2 | mobile zu `clinical.prescription` | "Umthetho" | umthetho = law/rule; medication label suspected. nd "Imithi" / sn "Mishonga" look plausible. |
  | 3 | mobile zu `clinical.diagnosis` | "Ukwesabiswa" | reads as "being frightened"; nd "Ukugula" / sn "Chirwere" look plausible. |
  | 4 | mobile nd/zu `drug_sub.dose` | "Isango (…)" | isango = gate/door; dose-label suspected. sn "Dosi" (borrowing) looks plausible. |
  | 5 | mobile sn `education.clinician_pick` | "Sarudzo yeGurukota" | gurukota = government minister; clinician label suspected. |
  | 6 | ehr-frontend nd/zu `clinical.allergies` | "Ukungakwazi" | ukungakwazi = inability/ignorance; allergy-label suspected. sn "Kusada" also suspect. |
  | 7 | ehr-frontend sn `clinical.bp` | "Mafuta Eropa" | mafuta = fat/oil ("blood fat" for blood pressure); mobile sn "Mhaka yeRopa" differs — surfaces disagree. |
  | 8 | ehr-frontend sn `clinical.history` | "Nhoroondo yeChechi" | chechi = church; "history of presenting illness" → "church history" suspected machine translation. |
  | 9 | ehr-frontend sn `clinical.examination` | "Kuonekwa" | vague ("to be seen"); nd/zu "Ukuhlolwa" looks plausible. |
  | 10 | mobile zu `meds.refillCancelled` | "sikhansellwe" vs nd "sikhanselelwe" | orthographic inconsistency between the two Nguni locales — one spelling is wrong. |
  | 11 | mobile zu `adherence.missed` | "Kwasilaphala" vs nd "Kwaphoswa" | different roots for the same key — confirm the clinically intended sense ("missed a dose"). |
  | 12 | mobile sn `adherence.at_risk` | "Ari Munhamo" | munhamo = poverty/suffering; risk-state wording suspected. |
- Needed: named nd/zu/sn speaker(s) with clinical background confirm or
  replace every row above, reconcile the mobile↔frontend disagreements
  (temp, bp), and rule on the uncovered dosing-frequency path: either move
  frequency/unit strings into the gated locale system or record an
  explicit product decision that they stay data/LLM-driven with a
  named-owner verification step.
- CLINICAL_REVIEWER: PENDING — no reviewer yet. Do not open the pilot gate.
