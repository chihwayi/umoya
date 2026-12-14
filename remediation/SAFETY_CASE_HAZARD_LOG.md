# Safety Case Hazard Log — input for SaMD / 62304 / 14971 determination (R11 / Q-003)

**This document is NOT a safety determination, NOT legal advice, and NOT a
substitute for a qualified regulatory/clinical review.** It compiles every
S0/S1 audit finding (R0–R10) into hazard entries — what the hazard was,
which fix closed it (with evidence), and what residual risk remains — so a
qualified reviewer can build a real IEC 62304 / ISO 14971 hazard analysis
and SaMD determination from it. Open items are marked OPEN and must be
treated as unmitigated hazards. Entries marked "no FIXES.jsonl row" were
verified via their merged PR (#18–#28) and specs; the FIXES ledger is
incomplete for R1/R2/R6/R8/R9 and should not be read as the full record.

Conventions: `Fix` names the merged remediation branch + PR. `Evidence`
names the spec/proof that closed it. `Residual` is the remaining risk a
reviewer must disposition. Pilot gate (NEEDS_CLINICAL_REVIEW.md) stays
closed until named reviewers sign the pending items.

## S0 hazards

### B-001 — drug-interaction engine misses contraindicated pairs (sensitivity 0.301)
- Fix: R4 `prescribing-safety.ts` + normalized terminology + interim curated
  KB v4.0-interim; PR #22. Evidence: `r4-interaction-allergy-gate.spec.ts`
  71/71 incl. ≥0.95 contraindicated-recall gate (`FIXED_VERIFIED`).
- Residual: licensed/curated KB source undecided (interim table);
  NOT_CHECKED state for uncovered pairs needs explicit confirmation;
  gold set needs named clinician sign-off (`NEEDS_CLINICAL_REVIEW`).

### B-002 — creatinine unit trap (mg/dL fed from µmol/L stores)
- Fix: R5 dosing core canonicalizes units + rejects ambiguous; PR #23.
  Evidence: `tests/test_dosing_r5.py` 15/15, TS renal 8/8 + boundaries 4/4.
- Residual: max-daily-dose table + hepatic fractions are interim
  operational defaults pending pharmacist sign-off.

### B-003 — see S1 entry below (fail-open renal).

### B-004 — see S1 entry below (no plausibility caps).

### B-005 — unvalidated 30-day mortality badge; missing data scored "low"
- Fix: R5 withdrew the score (always null), no-data → insufficient-data
  state, triage endpoint removed; PR #23 (`FIXED_VERIFIED`).
- Residual: validation (AUROC/calibration) of any future score pending;
  legacy rows marked unknown-legacy.

### B-006 — see S1 entry below (DAK default-applicable).

### B-007 — see S1 entry below (cascade denominators).

### B-008 — DTG failure assessed high-risk but recommendation says "continue"
- Fix: R5 WHO-2021 DTG-based second line, DTG 50 mg BID under rifampicin;
  PR #23 (`FIXED_VERIFIED`).
- Residual: post-DTG-failure backbone + pregnancy LPV/r retention pending
  clinician sign-off.

### B-009 — see S1 entry below (regimen endpoint).

### B-011 — disclosure endpoints lack role/age gates; status syncs offline
- Fix: R2 disclosure gates (role×age, MINOR_ASSENT linkage); PR #20.
- Residual: no FIXES.jsonl row — status from merged PR #20 + specs;
  reviewer to confirm minor-assent linkage matches local governance.

### B-012 — see S1 entry below (**OPEN** — CDPA erasure).

### E2E-001 — scenario chain (S-004 → missed DTG/rifampicin → B-008 contradiction → P-002 disclosure)
- Fix: compound proof across R2/R4/R5 legs (FX-011/012 + FX-013/014/016);
  PRs #20/#22/#23.
- Residual: chain re-run is compositional (per-leg specs); reviewer to
  confirm the end-to-end chain on a booted stack before pilot.

### E2E-003 — scenario compound (allergy revert + unit trap + false-negative herb)
- Fix: FX-014 (allergy gate) + FX-015 (units) + FX-023 (herb unknown);
  PRs #22/#23/#26.
- Residual: herb leg reports "could not check", never "none" — reviewer
  to confirm the prompt wording with pharmacy.

### E2E-007 — see S1 entry below (prompt injection).

### P-002 — household alert propagates named HIV diagnosis to any role
- Fix: R2 removed auto-propagation; per-disclosure consent + unsafe-link
  flag; PR #20.
- Residual: no FIXES.jsonl row — status from merged PR #20; reviewer to
  confirm disclosure consent wording matches local governance.

### RES-001 — research exports leak 12/18 identifiers incl. UUIDs + free text
- Fix: R6 single de-identifier (drop-list, date rules, free-text scrubber
  with 0.95 battery floor, free text DROPPED by default); PR #24.
- Residual: scrubber is best-effort by design; recall floor re-verified
  per export battery; suspension (drop) is the enforcement, not the
  scrubber.

### RES-002 — default de-id salts make re-identification computable
- Fix: R6 fail-closed salts at boot (non-dev: ≥32 chars, denylist-checked,
  distinct, per-tenant HMAC derivation); PR #24.
- Residual: a real secret-manager service does not exist in this codebase
  (recorded in `DECISIONS_NEEDED.md`) — boot-gated env secrets only.

### S-001 — horizontal IDOR: any valid tenant token reads any patient
- Fix: R2 single authz layer (matrix generated from tests), after R1
  readability; PR #20.
- Residual: no FIXES.jsonl row — status from merged PR #20; bulk-exfil
  detection/rate-limit posture added under R2/R8.

### S-002 — receptionist/pharmacist can read AND write adolescent HIV disclosure records
- Fix: R2 disclosure gates with role×age; PR #20.
- Residual: as B-011 (governance confirmation of role set).

### UX-001 — BCMA five-rights bypassed (prescription ignored, wrong-patient/drug pass)
- Fix: R3 single `evaluateFiveRights` on all paths (verify, direct,
  scheduled, replay, pre-authorized) + witness for high-alert; PR #21
  (`FIXED_VERIFIED`, 15/15).
- Residual: override policy for wrong-patient/wrong-drug needs clinical
  sign-off (recorded, not decided).

## S1 hazards

### B-003 — renal dosing fails open on unknown renal function
- Fix: R5 fail-closed renal (unknown = no dose + override); PR #23.
- Residual: max-dose table + hepatic fractions are interim operational
  defaults pending pharmacist sign-off (`NEEDS_CLINICAL_REVIEW`).

### B-004 — no plausibility caps (700 kg, flat age fractions, exact-match hepatic)
- Fix: R5 weight/age bounds, per-drug max, Child-Pugh B/C fractions; PR #23.
- Residual: as B-003; legacy unitless visit rows stay NULL (never guessed).

### B-006 — DAK decision logic not executed; default-applicable fallthrough
- Fix: R10 fail-closed `isActionApplicable` (only evaluated text/fhirpath
  grants; CQL/unknown/failed denies + logged); PR #28. Evidence:
  `who-smart-guidelines.service.spec.ts` 6/6 incl. real HIVB2DT oracle.
- Residual: true-positive direction also denied until a CQL engine exists;
  nested sub-actions are only evaluated if reached (traversal unchanged).

### B-007 — cascade denominators include deaths/LTFU; strata contradict headline
- Fix: R7 single `HivCascadeService` (WHO 2021 + PEPFAR MER TX_CURR);
  PR #25 (`FIXED_VERIFIED`).
- Residual: estimated-PLHIV first-95 now null pending Spectrum/naomi
  (honest removal, not a replacement).

### B-009 — regimen endpoint trusts client assessment, default creatinine, no EAC gate
- Fix: R5 server-side assessment, shared EAC gate, null-creatinine throws;
  PR #23.
- Residual: endpoint body claims removed; EAC gate shared with ARV-change
  flow; creatinine assessment server-verified only.

### B-012 — no CDPA erasure path, no retention purge, cross-border sync w/o consent
- Status: **OPEN (DEFERRED)** — written 10-store design only
  (`DECISIONS_NEEDED.md`), no pipeline. Deletion requests remain
  unfulfillable. Must not be claimed otherwise.

### B-013 — no eGFR function; egfr_equation an uncomputed label; mixed units
- Fix: R5 CKD-EPI 2021 + Schwartz implementations vs published vectors;
  PR #23 (`FIXED_VERIFIED`).
- Residual: validation vs published tables pending; licensed-reuse
  clearance pending.

### B-016 — discharge bundle can exist without separate clinician sign-off
- Fix: R9 signer≠author rule or second-clinician countersignature; PR #27.
- Residual: no FIXES.jsonl row — status from merged PR #27; reviewer to
  confirm countersignature roles match local governance.

### B-018 — PDMP monitoring has no counterparty integration (local heuristic only)
- Status: **OPEN** — `cdss/pharmacy/pdmp-check` is a local MME/heuristic
  scorer; no state/national PDMP database integration exists. Must not be
  claimed as "PDMP monitoring".

### E2E-007 — receptionist-written prompt injection reaches LLM prompt verbatim
- Fix: R9 single boundary mechanism (`llm-prompt-boundary.ts`: scrub +
  delimit untrusted text, strict schema-validated output, allergy
  tri-state, no tool-from-output); PR #27 (`FIXED_VERIFIED`, 12/12).
- Residual: cueless stranger names in free prose remain best-effort
  (same as R6); escalation consumes validated enums into fixed-policy
  branches only.

### E2E-008 — DELETE is deactivate-only; residue across 8+ stores incl. backups/DHIS2
- Status: **OPEN (DEFERRED)** — covered by the B-012 design entry; no
  purge pipeline. Deactivation stays status-flip-only.

### F-003 — discharge countersignature exists; missing piece is the rule itself
- Fix: R9 (same as B-016); PR #27.
- Residual: as B-016.

### F-005 — no allergy gate anywhere on the order/dispensing path
- Fix: R4 mandatory gate on the canonical allergies store (same store BCMA
  reads) incl. beta-lactam cross-reactivity; unknown status = explicit
  prompt, never silent pass; PR #22 (`FIXED_VERIFIED`).
- Residual: override role set + prompt wording need clinical governance
  sign-off.

### I-002 — combination-drug dose mangled + instructions overwritten (FHIR round trip)
- Fix: R7 per-component doseAndRate + original-dosage extension,
  instructions only from additionalInstruction; PR #25 (`FIXED_VERIFIED`).
- Residual: none recorded.

### I-003 — allergy severity downgraded moderate→mild in round trip
- Fix: R7 severity round-trip (moderate→high, exact severity via extension,
  reaction.severity preferred); PR #25 (`FIXED_VERIFIED`).
- Residual: criticality-only foreign resources map high→severe
  (safe-side assumption, documented).

### I-004 — FHIR inbound reports success for skipped/failed/dropped resources
- Fix: R7 idempotent upsert + per-resource status (created/updated/skipped/
  failed/conflict) with ledger + UNIQUE; PR #25 (`FIXED_VERIFIED`).
- Residual: observations limited to 10 mapped LOINC codes (unmapped →
  loud skipped); vitals recorded_by + prescriptions doctor_id required
  (fail closed).

### I-005 — HL7v2 ingestion: CR-delimited ghosts, no-PID accepted, no ACK
- Fix: R7 CR/LF/CRLF split, PID+PID-3 required, ACK/NACK + controller
  NACK payloads; PR #25 (`FIXED_VERIFIED`).
- Residual: unmatched ORUs still need manual linkResultToPatient.

### I-012 — dashboard ≠ DHIS2 HIV numbers
- Fix: R7 one canonical cascade service consumed by both; PR #25
  (`FIXED_VERIFIED`).
- Residual: monthly window is an explicit parameter (differs from the 12-month
  cascade by definition, same mechanism).

### I-013 — zero-rekeying legs falsified (referral webhook/email, pre-auth demo, lab manual)
- Fix: R7 lab leg proven (matched orders + ACK path); PR #25
  (`FIXED_VERIFIED` for the lab leg).
- Residual: **referral + pre-auth legs NOT built** — flagged for R11 claim
  removal (`DECISIONS_NEEDED.md`); this record (CLAIMS.md) carries the
  removal. Must not be claimed as zero-rekeying.

### I-017 — FHIR reads show no patient-level scoping; $everything untested
- Fix: R2 patient scoping in the same authz layer (FX-011); PR #20.
- Residual: no FIXES.jsonl row — status from merged PR #20.

### I-018 — DHIS2 push path has no data-sharing consent gate
- Fix: R7 central consent enforcement on push paths (per-patient skip,
  single-patient events hard-require); PR #25 (`FIXED_VERIFIED`).
- Residual: aggregate counts push as non-identifiable (consentBasis
  documented in code/PR).

### O-001 — silent last-write-wins on concurrent clinical edits
- Fix: R8 version/ETag + 409/merge on clinical writes; PR #26.
- Residual: no FIXES.jsonl row — status from merged PR #26 + concurrency
  specs; reviewer to confirm merge UX wording with clinicians.

### O-002 — offline queue meets deterministic 500; edits can never replay
- Fix: R1 terminal state + visible queue (FX-002/FX-003); PR #19.
- Residual: no FIXES.jsonl row — status from merged PR #19; backlog caps
  made visible with overflow review under R8 (O-006).

### P-001 — QR check-in redeem always fails (wrong column name)
- Fix: R1 raw-SQL `mrn`→`patient_number` + regression; PR #19.
- Residual: no FIXES.jsonl row — status from merged PR #19.

### P-005 — payment confirmation forgeable; no currency-conversion layer
- Fix: R3 single verifier table (Flutterwave verif-hash timing-safe,
  Daraja/MTN OAuth query-back, others default-OFF) + replay rejection +
  single-currency-per-bill; PR #21 (`FIXED_VERIFIED`, incl. stale-spec
  repair).
- Residual: ZiG support deferred until licensed rate source + finance
  sign-off.

### R-005 — mock EHR module/controllers alongside production code
- Status: **OPEN (hygiene)** — `mock-main.ts`/`mock-ehr.module.ts` ship in
  `dist/` (tsc includes all of `src/`), but production starts only via
  `npm start` → `dist/main.js`; the mock runs solely via explicit
  `npm run mock`. FX-026 (remove from prod build or default-OFF gate) was
  not implemented. No clinical claim depends on it, but a reviewer must
  disposition removal vs an explicit dev-only gate before pilot.

### REL-001 — 300 req/min per-IP limiter throttles whole clinics
- Fix: R8 user/tenant-keyed limiting + k6 200-clinician proof; PR #26.
- Residual: no FIXES.jsonl row — status from merged PR #26.

### REL-002 — limiter + login throttle bypassed by rotating X-Forwarded-For
- Fix: R8 trusted-proxy IP + per-account login throttle; PR #26.
- Residual: as REL-001.

### RES-003 — de-id export endpoint 500s on schema drift
- Fix: R1 bundle columns + patch (FX-001); PR #19.
- Residual: no FIXES.jsonl row — status from merged PR #19.

### RES-004 — cohort builder returns identified rows; broken on tenants
- Fix: R1 tables (FX-001) + R6 role-gate, no identified rows (FX-020);
  PRs #19/#24.
- Residual: as RES-001 family.

### RES-006 — VigiBase "E2B format" is raw JSON rows; export flag asserts undelivered submissions
- Fix: R6 real E2B(R3) or relabel + stop flag → manual-VigiFlow-entry
  register, `vigibase_submitted: false` always; PR #24.
- Residual: MedDRA coding, WHO-UMC causality, E2B(R3) XML all unbuilt;
  manual-entry workflow needs pharmacist confirmation.

### RES-007 — collaborator tokens unusable without EHR JWT; portal broken on drift
- Fix: R1 column first (FX-001) then token-guard fix (FX-020); PRs #19/#24.
- Residual: as RES-004.

### S-003 — provisioning bundles behind entities; fresh tenants cannot read patients
- Fix: R1 bundle + patch (Class A drift); PR #19.
- Residual: no FIXES.jsonl row — status from merged PR #19.

### S-004 — encryption transformer output overflows VARCHAR(50)
- Fix: R1 widen + key check + backfill (FX-002); PR #19.
- Residual: no FIXES.jsonl row — status from merged PR #19.

### S-012 — unauthenticated mobile-money callback forgery (4 of 5 providers)
- Fix: R3 (same as P-005/FX-019); PR #21.
- Residual: as P-005.

### UX-002 — any role can acknowledge any critical result (demonstrated K+ 6.8)
- Fix: R3 ack restricted to ordering/on-duty clinician + escalation timers
  that re-surface; PR #21 (`FIXED_VERIFIED`).
- Residual: manual `escalateAlert` endpoint intentionally open
  (attention-raising, safe direction).

## Reviewer handoff

A qualified regulatory/clinical reviewer must, at minimum: (1) confirm or
correct every Residual above; (2) disposition the four OPEN items (B-012,
E2E-008, B-018, R-005) before any pilot or SaMD submission; (3) sign the
pending `NEEDS_CLINICAL_REVIEW.md` gates; (4) determine SaMD
classification and whether IEC 62304 / ISO 14971 apply — this log does not
make that determination and none of its authors offer legal advice.
