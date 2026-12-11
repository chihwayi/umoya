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
