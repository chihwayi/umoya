# CLINICAL SOURCES (remediation source register)

Per remediation prompt §0 rule 4 and lesson 4 of R5: every threshold, dose,
and equation below names a cited, current, named-version source. Anything
that could not be sourced lives in NEEDS_CLINICAL_REVIEW.md with safe-fail
behaviour instead of a guess.

## R5 — Renal dosing & eGFR (FX-015)

- Creatinine unit definition: 1 mg/dL == 88.4 µmol/L (molecular weight of
  creatinine 113.12 g/mol — definitional, no citation needed).
- Cockcroft-Gault (units mg/dL, adults): Cockcroft DW, Gault MH.
  Prediction of creatinine clearance from serum creatinine.
  J Clin Pharmacol. 1976;16(1):16-24.
- CKD-EPI 2021 race-free equation: Inker LA, Eneanya ND, Coresh J, et al.
  New creatinine- and cystatin C-based equations to estimate GFR without
  race. N Engl J Med. 2021;385(19):1737-1749. Validated in adults (≥18 y).
- Bedside Schwartz (IDMS-traceable): Schwartz GJ, Work DF. Measurement and
  estimation of GFR in children and adolescents.
  J Am Soc Nephrol. 2009. Validated ~1-17 y; NOT neonates/LBW infants.
- Child-Pugh classification (A 5-6, B 7-9, C 10-15): Pugh RN et al.
  Transection of the oesophagus for bleeding oesophageal varices.
  Br J Surg. 1973. Hepatic dose fractions here are conservative operational
  defaults, NOT drug-specific guidance — pharmacist verification required
  (NEEDS_CLINICAL_REVIEW.md).
- Max-daily-dose table: BNF 87 (2024) monograph maxima + SPC ranges
  (gentamicin, amikacin, vancomycin, digoxin, metformin, enalapril,
  lisinopril, furosemide, ceftriaxone, ciprofloxacin, metronidazole,
  azithromycin, amoxicillin, ampicillin, paracetamol). Vancomycin mg/kg
  bands cross-checked against ASHP/IDSA 2020 (Rybak et al., Am J Health-Syst
  Pharm. 2020). INTERIM — pharmacist sign-off required.
- Lab reference framing (plausibility windows): standard adult reference
  intervals (Tietz / ARUP-style ranges); ESRD values can exceed 15 mg/dL —
  the 30 mg/dL reject gate is an operational input-validation bound.
- Plausibility bounds (weight ≤300 kg, age ≤120 y): operational input
  validation, not clinical limits — above-bound orders require pharmacist
  verification (fail closed).

## R5 — ART regimen logic (FX-016)

- Preferred first- and second-line ART (DTG + 2 NRTIs; TDF+3TC backbone when
  TDF usable; DTG-based preferred second-line after NNRTI failure):
  WHO consolidated guidelines on HIV. Geneva: World Health Organization;
  2021 (update with new clinical guidance noted January 2026 — DTG-based
  regimens remain preferred, including in pregnancy and with TB
  co-treatment).
- DTG 50 mg twice daily with rifampicin: WHO consolidated guidelines on
  HIV, 2021 (same source; already cited per-entry in R4's
  curated-interactions.ts for the interaction itself).
- INSTI resistance codons (DTG R263K/G118R; first-generation
  N155H/Q148H/K/R): Stanford HIV Drug Resistance Database + WHO HIV drug
  resistance report series (surveillance summaries). Exact switch pathway
  after confirmed DTG failure is NOT standardized in WHO 2021 — routed to
  specialist + resistance test instead of a hardcoded regimen
  (NEEDS_CLINICAL_REVIEW.md).
- EAC-before-switch pathway: WHO 2021 (enhanced adherence counselling with
  repeat VL before regimen switch); implemented by reusing the service's
  existing EAC gate, not a new rule.

## R5 — Mortality badge (FX-017)

- No mortality equation is claimed. NEWS2 thresholds referenced for the
  composite's acuity bands: Royal College of Physicians. National Early
  Warning Score (NEWS) 2. London: RCP; 2017. The composite itself is
  explicitly UNVALIDATED — no AUROC/calibration/Brier exists for it, so no
  probability is emitted (NEEDS_CLINICAL_REVIEW.md records the validation
  gate before any validated claim may ship).

## R5 — CVD risk (FX-027)

- Points tables: Wilson PWF et al. Prediction of coronary heart disease
  using risk factor categories. Circulation. 1998;97:1837-47; NIH National
  Cholesterol Education Program ATP III executive summary, JAMA.
  2001;285(19):2486-97. Implemented for ages 20-79 only (model validity
  boundary). Output is an UNVALIDATED estimate — validation against
  published Framingham tables (or WHO/ISH/SCORE2 if adopted) is a
  NEEDS_CLINICAL_REVIEW.md human gate.

## R6 — De-identification Safe Harbor basis (FX-020)

- Identifier set, year-only dates, 90+ age aggregation: HIPAA Privacy Rule
  Safe Harbor method, 45 CFR 164.514(b)(2) — 18 identifier categories
  removed; all elements of dates except year; ages 90+ aggregated into a
  single category. See HHS Office for Civil Rights, Guidance Regarding
  Methods for De-identification of Protected Health Information (2012,
  updated online). The canonical drop-list
  (`services/ehr-service/src/services/deidentify.ts`, `IDENTIFIER_KEYS`)
  is a superset of that list; small-cell suppression (minRows 5) is an
  operational disclosure control, not part of Safe Harbor.
- Free-text scrubber recall battery: seeded synthetic PHI across all 18
  Safe Harbor categories; measured recall 22/22 = 1.000 against the 0.95
  in-spec floor. The 0.95 floor is an implementer-set operational bar, NOT
  a regulatory threshold — reviewer sign-off recorded in
  NEEDS_CLINICAL_REVIEW.md.

## R6 — Kaplan-Meier Greenwood CI (FX-025)

- Estimator + Greenwood variance: Greenwood M. The natural duration of
  cancer. Reports on Public Health and Medical Subjects, No. 33. London:
  HMSO; 1926. Implemented CI is the PLAIN (linear) Greenwood interval
  clamped to [0,1] — not the log or log-log transform lifelines uses by
  default, so point-by-point agreement with lifelines holds only to the
  shared 1e-3 output precision, and tail CIs may differ by transform.
- Output precision 1e-3 (3dp) by construction; no 1e-6 claim is made or
  supportable off this output (audit RES-005).

## R7 — Canonical HIV cascade (B-007, I-012)

- Cascade definitions (diagnosed -> on treatment -> virally suppressed,
  suppression threshold <1000 copies/mL, strata disaggregation):
  WHO consolidated guidelines on HIV. Geneva: World Health Organization;
  2021 (strategic-information chapter: the 95-95-95 cascade).
- Numerator rule ("currently receiving ART at end of reporting period";
  deaths, transfers out, and stopped/lost-to-follow-up not counted as
  currently on treatment): PEPFAR Monitoring, Evaluation, and Reporting
  (MER) Indicator Reference Guide, TX_CURR definition. Exact MER guide
  version to be pinned by the programme (this register records the
  definition, not a version number — no version is invented here); the
  exclusion SET is what the canonical service guarantees and it matches
  the audit's expected behaviour (deaths/LTFU/discontinued/transferred
  excluded from every denominator).
- VL window: 12 months ending the period date for the 95-95-95 cascade
  (programme convention shared with the prior dashboard); explicit
  per-call parameter for aggregate-month use. Window choice is a
  reporting convention, not a clinical threshold.

## R9 — LASA tall-man pairs (UX-004)

- Tall-man renderings (hydrALAZINE/hydrOXYzine, predniSONE/prednisoLONE,
  DOBUTamine/DOPamine, glipiZIDE/glyBURIDE, vinBLAStine/vinCRIStine,
  TOLAZamide/TOLBUTamide, sulfADIAZINE/sulfiSOXAZOLE, niCARdipine/
  NIFEdipine, methylPREDNISolone/methylTESTOSTERone, risperiDONE/
  rOPINIRole, HYDROmorphone): FDA Name Differentiation Project,
  fda.gov/drugs/medication-errors-related-cder-regulated-drug-products/
  fda-name-differentiation-project, cross-checked against the ISMP List
  of Confused Drug Names with Tall Man Letters. Only attested pairs are
  embedded; the module claims nothing beyond its list ('not-listed').
- Wearable reference ranges used by flagReading: standard adult reference
  intervals — INTERIM pending named clinician confirmation
  (NEEDS_CLINICAL_REVIEW.md); every range carries a `source` field
  stating its operational-default basis so the provisional status is
  visible in code, not just in this register.
