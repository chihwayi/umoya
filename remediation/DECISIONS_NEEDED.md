# DECISIONS NEEDED (remediation stop-and-ask log)

Per remediation prompt §0 rule 11: stop and ask only for credentials/licences,
irreversible actions, clinical decisions you cannot source, or product
decisions with real tradeoffs. This file lists them; work continues elsewhere.

## R4 — Interaction knowledge-base licence (FX-013, B-001) — OPEN

The enforcement mechanism and normalization layer are built and tested
(`services/ehr-service/src/services/prescribing-safety.ts`,
`services/ehr-service/src/config/curated-interactions.ts`, interim version
`r4.0-interim`). The CURATED table those read is an interim hand-built set
drawn from WHO consolidated HIV guidelines (2024), BNF/Stockley's monographs,
CredibleMeds QT lists, and national TB/HIV co-treatment guidance — sufficient
to prove the mechanism, NOT a substitute for a maintained licensed feed.

Concrete legally-shippable options (owner decision required):

| Option | Licence / cost | Coverage | Tradeoff |
|---|---|---|---|
| First Databank (FDB) | Commercial licence, per-bed/API pricing | Broad, maintained, severity-graded | Cost; contract + update-feed integration work |
| Micromedex (Merative) | Commercial licence | Broad, maintained | Cost; API integration work |
| Stockley's (Pharmaceutical Press) | Commercial licence | Strong interactions depth | Cost; primarily UK formulary framing |
| OpenFDA / DailyMed labels (SPL) | US public data, free | Authoritative label text, not a computable interaction graph | Free but requires building/maintaining the graph ourselves |
| DrugBank (academic/free tier vs commercial) | Free tier is non-commercial/academic; commercial use needs licence | Good computable DDI set | Licence boundary must be cleared with UMB/legal before shipping |
| ONC/shippable open sets (e.g. NDF-RT-derived, VA NDF-RT is retired) | Varies; verify per-source | Patchy recency | Needs currency review; SADC ARV/TB coverage gaps likely |
| Keep curated-interactions.ts maintained in-house | No licence cost; high clinical-maintenance cost | Only what we hand-enter + review | Recency risk; needs named pharmacist owner + quarterly review cadence |

Recommendation: pick a commercial maintained feed (FDB or Micromedex) OR
formally accept in-house curation with a named owner and quarterly review.
Until decided, `CURATED_KB_VERSION` stays `r4.0-interim` and
`NEEDS_CLINICAL_REVIEW.md` records the human sign-off gate before the
real-patient-pilot gate opens.

### Decision (owner, 2026-12-11)

- **Pilot**: in-house curated KB, restricted to the pilot formulary.
- **Owner**: `<named pharmacist>`. Review quarterly, and immediately on
  safety alerts or guideline changes.
- **Coverage honesty requirement**: drugs/pairs outside the curated KB's
  coverage must return `NOT_CHECKED`, never an implicit clean/pass result.
  This is a new, binding requirement on `evaluateInteractions` — **the
  current R4 implementation does not yet satisfy it** (see note below);
  must be closed before this decision counts as implemented, not just
  recorded.
- **Before pilot**: source reuse terms cleared for everything the curated
  table draws from (WHO/BNF/CredibleMeds/national guidance — confirm each
  is reuse-permitted, not just citable); gold set and allergy gate signed
  off by `<named reviewer>`.
- **In parallel**: request terms from Liverpool, Stockley's, Medi-Span, FDB
  — offline use, Zimbabwe/SADC pricing, redistribution rights, update
  cadence. This does not block the in-house pilot path above.
- **Revisit**: before expanding beyond the pilot formulary, or by `<date>`.

**Status: coverage-honesty requirement open — see follow-up note in R4's
PR review.** Everything else above is a recorded decision, not yet an
implementation checklist item.

## R4 — Clinical reviewer sign-off (FX-013 gold set, FX-014 gate) — OPEN

The rebuilt gold set and the allergy-gate behavior require review by a named
clinician/pharmacist before pilot (remediation exit criteria: human gate, no
self-certification). Recorded in `remediation/NEEDS_CLINICAL_REVIEW.md`;
test file carries `CLINICAL_REVIEWER: PENDING`.

## R3 — Currency/finance sign-off (FX-019) — CARRIED

See `remediation/R3_CURRENCY_DECISION.md`. ZiG support deferred until a
licensed rate source + finance sign-off exist. Unchanged by R4.

## R6 — Per-tenant secret store for research salts (RES-002/R-003) — OPEN

Salts fail closed at boot (missing/default/short/identical refuse non-dev
boot, per R1's ENCRYPTION_KEY pattern), and pseudo-IDs use per-tenant
HMAC-derived salts — but the globals come from environment variables.
No secret-manager service exists in this codebase. Per-tenant env vars or
a real secret store (rotation, audit, access control) is needed before
pilot. Until decided, the boot gate + derivation is the shipped control;
it is NOT a substitute for a managed secret store.

## R6 — VigiFlow/UMC credentials gap (RES-006) — OPEN

No UMC/VigiFlow registration or credentials exist in this repo, so real
E2B(R3) ICSR generation was deliberately NOT built (an unvalidatable
submission path would be a new false claim). The endpoint is relabelled
as a manual-entry register and never sets `vigibase_exported`. If the
programme obtains credentials + a validation path, E2B can be built then.

## R6 — Cohort role allowlist (RES-004) — OWNER CONFIRM

`PatientAccessService.canRunResearchCohort` authorises `researcher` and
`admin` only; clinician roles needing research cohorts must be provisioned
as researchers. Owner to confirm this allowlist (or widen it explicitly).

## R6 — Scrubber recall floor + default-drop (RES-001) — OWNER CONFIRM

In-spec recall floor is 0.95 (measured 22/22 = 1.000); free text defaults
to `drop`. Owner/reviewer to confirm the target and the battery's
adequacy (NEEDS_CLINICAL_REVIEW.md); any real export switching to
`scrub` needs fresh sign-off.

## R7 — DSR/erasure pipeline + clinical retention purge (B-012, E2E-008) — WRITTEN DESIGN, NO BUILD

Per the remediation prompt this sprint may deliver a written
legal/technical retention design instead of a partial erasure pipeline.
This entry IS that design. A full implementation is explicitly NOT
claimed: building a half-pipeline would look more complete than it is.

### What the audit proved (unchanged by R7)

- `deactivatePatient` flips `is_active` to false and keeps the row; audit
  rows, readings, trend alerts, household/disclosure/payment rows,
  VigiBase-exported flags, DHIS2 pushes, LLM prompt hashes, and backups
  all retain residue. No technical erasure path exists.
- No clinical-retention purge schedule exists (only automated deletion in
  the codebase is `active_staff_sessions > 30 days`).
- No DSR rectification/erasure endpoints exist; revocation is a
  status-flip on consent rows.

### Store-by-store purge/retention status (honest, 2026-12-12)

| # | Store | Residue on "deactivation" | Purge path today | Needed |
|---|---|---|---|---|
| 1 | Tenant Postgres (patients + clinical tables) | Full row retained (`isActive=false`) | None — no DELETE path | Per-patient hard-delete job with FK-ordered expungement; blocked by #2 |
| 2 | `hipaa_audit_logs` (append-only triggers block UPDATE/DELETE) | All entries retained | None by design | Legal ruling: audit-trail preservation vs CDPA erasure; if erasure wins, a privileged expungement procedure + re-chained hashes, owned by legal |
| 3 | Search/trigram indexes (`patients` GIN, phonetic match) | Derived from #1; rebuilt on reindex | None targeted | Rebuild/reindex step inside the #1 job; no separate store |
| 4 | Object storage (MinIO: clinical documents, DICOM, insurance OCR) | Files retained, keyed by patient/record | None | Patient-prefix bulk delete in the #1 job, with per-object receipt |
| 5 | Caches (in-memory/Redis-backed read models where deployed) | Stale reads persist until TTL | TTL expiry only | Key-prefix invalidation in the #1 job |
| 6 | Application logs / Sentry | PII may appear in error payloads (B-017 `beforeSend` scrub is FX-024/R9, not built) | None | R9 scrub + log-retention window (e.g. 30/90 days) set by legal |
| 7 | LLM-provider side (prompts sent to Ollama/Azure/Bedrock/Anthropic) | Provider retains per its own policy; we store only SHA-256 prompt hashes (irreversible) | No DPA evidenced in repo | DPAs + retention terms per provider before any patient-PHI prompt leaves (R7 gates the call on consent; the provider-side retention is still open) |
| 8 | Research datasets / de-identified exports (R6) | Exported files outlive the source row; pseudo-IDs are HMAC-derived (re-linkable with salts) | None — exports cannot be recalled | Export manifest (who/what/when per R6 collaborator tokens) + a revocation list for future issues; issued files flagged best-effort |
| 9 | DHIS2 national system (TEIs/events pushed) | Records persist in DHIS2 after local deactivation | No delete path in the integration | MOHCC/DHIS2-admin deletion request procedure (manual); push log (`dhis2_sync_log`) records exactly what left, per patient |
| 10 | Backups / PITR | Everything retained per backup window | No per-patient expungement | Backup-retention window (legal sets) + crypto-shredding option: per-patient data key destruction if per-patient encryption is adopted |

### Retention schedule (proposed, needs legal + clinical sign-off)

No clinical-retention purge schedule exists, so none is enforced. The
programme must set, at minimum: adult clinical records (years),
paediatric records (years past majority), HIV/TB programme registers
(MOHCC minimums), financial records (tax law), audit logs (legal hold),
backups (window). Until signed, the default is retain-everything — and
that default must be stated to data subjects, not implied.

### Decision needed (owner: legal + clinical governance)

1. Approve or amend the store table + retention windows above.
2. Rule on audit-log expungement (#2) vs legal-hold preservation.
3. Authorise building the #1 expungement job (FK-ordered, receipted,
   with DHIS2/MOHCC manual follow-up) — or accept status-flip-only
   deactivation with an updated privacy notice.
4. Confirm LLM-provider DPAs before patient-PHI prompts (R7 consent gate
   is necessary but not sufficient).

Residual risk if unbuilt: CDPA deletion requests remain unfulfillable;
state this in the privacy notice rather than implying erasure works.

## R7 — R11 collateral handoff: unverified "zero rekeying" + related claims (I-013, E2E-005, I-014, I-011)

R7 proved exactly one leg: lab-result import for MATCHED orders flows
order → results with no human typing (r7-hl7 ORU auto-link test). The
following legs were NOT built and must not stand as claims — R11's
collateral rewrite must remove or scope them:

- Referral exchange (I-013): sending is webhook-POST or email with an
  optional FHIR bundle payload; there is NO FHIR-native receiving end,
  so the receiving facility retypes. "Zero manual rekeying" for
  referrals is false — remove or scope to "electronic referral
  notification".
- Insurer pre-authorisation (I-013): the only live counterparty is the
  `medical-aid-demo-service` simulator (env-demo-fallback); no real
  insurer integration exists. Remove or scope to "demo".
- Legacy migration meds/history (I-014): the importer is demographics +
  free-text allergies/chronic-conditions only; structured meds/history
  importers do not exist. C-040's meds/history clause must be scoped to
  what the importer actually carries, or the importers built.
- DHIS2 "real-time two-way sync" (C-004/I-011): pushes are manual or
  scheduled batch (hourly at most, default OFF); R7 surfaces this
  honestly in `getSyncStatus.trigger`, but the brochure/store copy still
  claims real-time — rewrite or remove in R11.
- In-memory migration job store: restart loses pending (not imported)
  jobs; imported rows persist. Either persist jobs or document the
  re-upload path.

## R9 — Wearable native bridge: build or withdraw the sync claim (R-006) — PRODUCT DECISION, NOT BUILT

Per the remediation prompt this is a product tradeoff, not a logic bug,
so no code is claimed here. R9's P-008 (flag_reason + critical allowlist +
ingest enforcement) fixes the server-side flagging logic only — it does
NOT close R-006 and must not be read as doing so.

### What the audit proved (verified 2026-12-14, unchanged by P-008)

- `mobile/src/screens/WearableScreen.tsx` calls
  `NativeModules.HealthKitModule` (iOS) / `NativeModules.GoogleFitModule`
  (Android) for permissions + `fetchRecent`.
- No `*HealthKit*`, `*GoogleFit*`, or `*Wearable*` native file exists under
  `mobile/ios` or `mobile/android` (searched filenames and file contents,
  excluding build dirs) — neither module is implemented on either platform.
- On a real device both lookups resolve to `undefined`; the screen shows
  "HealthKit/Google Fit is not available on this device" — a message that
  misattributes a missing build-time bridge as a device limitation.
- Server-side `wearable_readings` ingestion + flagging works regardless
  (manual entry / future bridge), which is all P-008 hardens.

### Options (owner: product + clinical governance)

1. **Build the bridge** (significant scope, out of R9's budget): native
   HealthKit (iOS) + Google Fit/Health Connect (Android) modules exposing
   `requestPermissions` + `fetchRecent`, permission UX, background-sync
   policy, battery/data-use disclosure, and store-listing declarations.
   Then correct the fallback message.
2. **Withdraw the wearable-sync claim**: remove the sync UI (or gate it
   behind an explicit "coming soon" state that names the missing bridge),
   strip wearable-sync wording from collateral/R11 claims, and keep only
   the server-side reading store + flagging that P-008 hardened.

### Decision: Option 2 — withdraw the wearable-sync claim (2026-12-14)

Owner decision: withdraw, not build. The native HealthKit/Google Fit
bridge is out of scope for this remediation track (permission UX,
battery/data-use disclosure, and store-listing work belong to a dedicated
product sprint, not a line item here).

R11 must, as part of its claims/collateral rewrite:
- Remove or gate `WearableScreen.tsx`'s sync UI behind an explicit
  "coming soon" state that names the missing bridge (never the current
  "not available on this device" misattribution).
- Strip wearable-sync wording from all collateral/marketing claims.
- Keep the server-side `wearable_readings` store + P-008's flagging logic
  — that part is real and unaffected by this decision (manual entry and
  any future bridge both still use it).

Residual risk if undecided: users and collateral assume sync works; the
screen's fallback message blames the device.

## R9 — Sprint status: 2 of 12 findings not started — NOT A DECISION, A GAP

PR #27 (`remediation/r9-clinical-safety`) covers B-016/F-003, E2E-002,
UX-004, P-008, R-006 (decision record above), P-004, P-009, REL-003,
REL-004, B-017/S-011 — all independently re-verified (code read, specs
re-run or read, exact-set regression diff against R8's baseline: zero new
failures, tsc clean, no secrets in the diff).

Two findings assigned to R9 by `docs/UMOYA_REMEDIATION_PROMPT.md`'s
`FX-024` scope were **not started anywhere on the branch**:

- **E2E-007** — prompt-injection hardening (treat free text as untrusted
  data in prompts, delimiters, output schema validation, no tool/action
  execution from model output).
- **P-006** — Ndebele/Zulu/Shona clinical-vocabulary translation review
  (native-speaker review + CI lexicon check for dosing fields).

Per standing practice (same rule R-006 followed): a known gap gets
recorded, not silently merged as if the sprint were complete. PR #27 should
not be read as closing E2E-007 or P-006. Follow-up brief needed to either
fold these into R9 before merge or explicitly push them into R10.

## R6 — Date-shift salt reserved (RES-002) — RECORDED

There is deliberately NO date shifting: Safe Harbor year-truncation needs
no salt, and shifting would create linkable longitudinal patterns. The
date-shift env var is still REQUIRED at boot (fail-closed pair) but the
canonical mechanism marks it reserved-unused. Owner note: if a future use
case needs date shifting, it must come back as a new decision, not a
silent reuse.
