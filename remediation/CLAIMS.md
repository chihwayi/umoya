# Umoya Claims-Accuracy Record (R11 — source of truth for collateral authors)

No tracked marketing collateral file exists in this repo (the `umoya-ad.html`
draft was never committed — external artifact). This record is the internal
source of truth future collateral must draft from. Every row states what may
be claimed, what must not, and where it is enforced. Status as of R11
(branch `remediation/r11-claims-collateral`).

## R-006 — wearable / device sync: WITHDRAWN (owner decision 2026-12-14)

- May claim: "Automatic device sync — coming soon." Readings a care team
  records flow into the patient record; out-of-range readings are flagged
  (P-008 allowlist + ingest enforcement); trend alerts fire from the
  server-side `wearable_readings` store.
- Must NOT claim: Apple Health / Google Fit / Fitbit / Samsung / Garmin /
  Withings sync, Bluetooth pairing, 7-day sparklines, "connected" device
  lists, last-sync times, or synced-data dashboards.
- Enforced in: `mobile/src/screens/WearableScreen.tsx` (coming-soon card,
  no bridge calls), `mobile/src/components/patient/PatientHealthScreen.tsx`
  (fake `WEARABLES` list + local toggle removed),
  `patient-portal/src/pages/FitnessIntegrationPage.tsx` (flag-stamping
  connect/sync + hardcoded 8,234-step stats replaced with coming-soon),
  `ehr-frontend/src/pages/LandingPage.tsx` (all sync wording qualified).
- Server-side `wearable_readings` store + R9 P-008 flagging are unaffected
  and remain the only wearable claims with code behind them.

## R-001 — FHIR posture: façade, not native storage

- May claim: "FHIR R4 façade over the relational clinical record" —
  records are stored in 419 TypeORM relational entities and exposed/mapped
  as FHIR R4 (`services/ehr-service/src/fhir/mappers/*.ts`, `fhir/r4`
  types; server declares `fhirVersion: 4.0.1`).
- Must NOT claim: "FHIR is the data model", "FHIR-native storage".
- Enforced in: `ehr-frontend/src/pages/LandingPage.tsx` standards grid
  (façade wording, 2026-12-14).

## I-008 — no R5 support

- May claim: FHIR R4 only (`@types/fhir@^0.0.41`, `fhir.service.ts`
  hardcodes `fhirVersion: '4.0.1'`, zero `fhir/r5` hits in shipped code —
  verified 2026-12-14).
- Must NOT claim: "FHIR R4/R5" or any R5 support, until R5 is negotiated
  and built.

## I-016 — no parallel go-live

- No reconciliation/legacy-sync tooling exists in the codebase (zero
  parallel-go-live hits; `tenant-drift.service.ts` is tenant drift, not
  legacy-system divergence — verified 2026-12-14).
- Must NOT claim: running two systems in parallel during go-live, "zero
  downtime" cutover, or "zero manual re-entry", until such tooling is built.

## Out of R11 scope (left as-is, do not cite as verified)

- DHIS2 "bi-directional / real-time" wording on the landing page
  (needs its own finding + runtime proof).
- "FHIR R4 REST API with full resource coverage" (coverage unmeasured).
- Mortality-badge wording (remediated under R5/FX-017 in-code; landing
  copy not re-audited here).
- Bluetooth/BLE device registry (`DiabetesDeviceIntegration`): C-060
  UNVERIFIED — needs a real pairing test (Sprint D), not a copy change.
- PDMP: local MME heuristic only, no counterparty integration (B-018
  OPEN) — must not be claimed as "PDMP monitoring".

## Post-R11 landing-page consistency pass (2026-12-14, direct fix, no PR)

Full read-through of `ehr-frontend/src/pages/LandingPage.tsx` found internal
contradictions this sprint didn't cover (different numbers for the same fact
in different sections) — fixed directly, text-only, no backend risk:

- Module count: hero/stats/footer said "125+", the modules section header
  said "65+", the actual `modules` array has 119 entries. Unified to "119+"
  everywhere.
- AI capability count: "40+" in most places vs "25+" in the modules
  section. "40+" had no basis found (≈23 files with "ai" in the service
  filename, undercounting non-"ai"-named AI services like adherence-engine
  and mortality-risk, so the true count is plausibly higher, but nothing in
  R0–R11 established a verified figure). Unified to "25+", the more
  conservative of the two pre-existing numbers.
- Language count: "8 languages" is correct (matches the 8 locale files
  shipped) and used correctly in most places, but the hero's "SADC +
  Africa" proof point said "16 SADC countries, 40+ languages" — neither
  number has any code or deployment record behind it, and it contradicted
  the page's own correct "8 languages" claims. Changed to "SADC-first, 8
  languages".
- OpenEHR: listed in the standards marquee with zero `openEHR`/`archetype`
  hits anywhere in the repo. Removed. (CDA R2 stays — `ccda.controller.ts`/
  `ccda.service.ts` really implement CCD/discharge-summary/referral-
  summary/progress-note export.)

Not fixed, left as a judgment call for the product owner: the "Umoya AI
Live Feed" panel and its three stat bars (Sepsis Risk Score, CDSS Alert
Precision, ANC Cohort Coverage) are presented with a pulsing "Active"
indicator as if live telemetry, but are a hardcoded array and fixed
percentages. Also not re-verified in this pass: MCAZ compliance, AHFoZ
tariff claims, X12 837P/835, CIMAS eligibility, CRVS transport, PACTR
trial matching — plausible given the build history, but no sprint in this
remediation track has specifically audited them.
