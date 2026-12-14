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
