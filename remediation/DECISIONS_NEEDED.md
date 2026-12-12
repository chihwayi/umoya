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

## R6 — Date-shift salt reserved (RES-002) — RECORDED

There is deliberately NO date shifting: Safe Harbor year-truncation needs
no salt, and shifting would create linkable longitudinal patterns. The
date-shift env var is still REQUIRED at boot (fail-closed pair) but the
canonical mechanism marks it reserved-unused. Owner note: if a future use
case needs date shifting, it must come back as a new decision, not a
silent reuse.
