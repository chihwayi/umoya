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
