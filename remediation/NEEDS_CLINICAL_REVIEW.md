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
