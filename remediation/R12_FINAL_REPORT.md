# R12 Final Report — verification & re-audit (closing sprint, R0–R12)

Branch: `remediation/r12-verification`. Measured tree: main @ `c171d6d7`
(PR #30), which contains R0–R11. This sprint fixes nothing new by design —
except the Q-001 mutation-killing tests below, all changes are measurements.
If something genuinely unfixed turned up, it is recorded, not fixed.

Methodology re-applied from the original audit: same severity scale
(S0–S4), same verdict vocabulary (VERIFIED / FAIL / PASS / ABSENT /
MISLEADING / UNVERIFIED / DEFERRED), same positive-control probes
(S-014 `' OR '1'='1`, O-003 idempotent replay, O-005 offline allergy
fail-closed, I-009 SNOMED load), same 4-mutant KM sample, and the same
exact-set regression-diff discipline every sprint used. Numbers below are
observed on this branch unless marked otherwise.

## 1. Positive controls — all still pass

| Control | Re-run | Result |
|---|---|---|
| S-014 SQLi/traversal (was PASS) | Static vector scan: no template-literal `where`, one static CASE `orderBy` (no user input), all search paths `$`-parameterized (`patient.service.ts` ILIKE `:query`/`:searchTerm`); `:id` uuid-cast fail-closed path unchanged; `r8-sanitize` + `red-team.adversarial` suites 56/56 green | PASS, still holds. Minor input-echo noted in the original audit (S4) unchanged — not re-litigated |
| O-003 idempotent replay (was RUNTIME-PROVEN PASS) | No commits touch the replay/idempotency path since the audit's live run (history: only R1 O-002 and R8 O-004/O-006 touched offline sync); FX-023 (concurrency) touches versions/409 only | Behavior preserved by continuity. Gap carried forward: `offline-sync.service.spec.ts` still does not compile (audit staleness class D) — recorded, not fixed here |
| O-005 offline allergy + encrypted storage (was PASS) | Allergy path returns `blocked`/`clear`/`unknown` verdicts, never all-clear on stale/missing cache (`offlineAllergySafety.ts` + R8 O-004 flags intact); AES-256 key is `getRandomBytesAsync(32)` held in OS Keychain/Keystore — no password-derived key, so the KDF hardening note is moot | PASS, still holds |
| I-009 SNOMED CT loaded (was VERIFIED bright spot) | RF2 `SnomedCT_InternationalRF2_PRODUCTION_20251101T120000Z` on disk with importers (`import-snomed-rf2.sh`, `import-snomed-postgres.js`); `snomed_*` tables + `snomed/search|validate|map` endpoints still wired | Still loaded. License check (outstanding per FIX_PLAN): **no affiliate/Member license record exists anywhere in the repo** — use remains unlicensed-on-file. Carried forward as an operator action, not a code fix |

## 2. Mutation sample Q-001 — from 3/4 surviving to 4/4 killed

Re-applied the audit's four hand mutants to `kaplan-meier.service.ts`
(file restored byte-identical after each run, `git diff --stat` clean):

| Mutant | Before (audit) | Now (spec + 4 killing tests) |
|---|---|---|
| M1 Greenwood `+= 0` (CIs collapse) | SURVIVED | **KILLED** — nonzero-width CI test (`lowerCI 0.326 < S < upperCI`) |
| M2 clamp removal (`[0,1]`) | SURVIVED | **KILLED** — exact `lowerCI 0 / upperCI 1` test on 2-patient set |
| M3 median `<` vs `<=` at S=0.5 | SURVIVED | **KILLED** — median-fires-at-exact-0.5 test |
| M4 control (break KM product) | KILLED | KILLED (2 failed, as before) |

R6's FX-025 had hardened the service (explicit null-CI degenerate
branch, clamps, 3dp) but added no CI assertions — the suite pinned point
estimates only, exactly the audit's blind spot. The four new tests live
in `kaplan-meier.service.spec.ts` (now 7/7 green); **no production code
was changed**. Q-001 is closed by measurement strength, not by new
product behavior.

## 3. Never-weakens guarantee (Q-002 core)

Every sprint already ran exact-set diffs; R12 did one comprehensive
pass over the whole track:

- Sampled all four test-repair commits in main's history and read each
  spec diff: `b928bf1a` (FX-019 — replaced a test that blessed unsigned
  callbacks with verified-credit assertions: strengthened, not
  weakened); `3ef791e1` (I-018 — mock grants consent for the TEI-mapping
  test while `r7-dhis2.spec.ts` separately pins the denial path:
  legitimate scoping, denial still tested); `b341fb50` (RES-004 —
  `p.sex` → `p.gender`, same parameterized assertion against the true
  schema); `6395076e` (R2 — new required authz deps mocked in, zero
  assertion changes). No repair deletes or softens an assertion that
  guards a finding.
- Revert spot-check (throwaway branch `r12-throwaway-revert-check`,
  deleted after): restored pre-R10 `who-smart-guidelines.service.ts`
  under the current B-006 spec → 4 failed / 2 passed (the four
  default-true pins go red; unconditional + withholding hold). Guard
  tests fail when the fix is reverted, as required. The throwaway
  branch was deleted; no revert scratch was committed.

## 4. Final full-suite state (all five harnesses, this branch)

| Harness | Result | Delta vs track baseline |
|---|---|---|
| ehr-service jest | 203 suites pass / 32 fail (1565/1591 tests pass) — failing set byte-identical to the R10-verified baseline (36 normalized entries incl. dual-prefix controller lines; all pre-existing staleness, none touching R12 files) | zero new failures |
| cdss-service pytest (service venv) | 143 pass, 1 fail (`test_llm_provider_governance…allows_registered_policy` — proven pre-existing on the clean tree via stash check in R10) | zero new failures; includes the B-015 8/8 lock-in |
| mobile jest | 5 suites / 35 tests pass | clean |
| ehr-frontend craco | 51/52 pass (`TriageQueue` AI-suggest lookup — proven pre-existing on the clean tree via stash check) | zero new failures |
| patient-portal | 1/1 pass | clean |

`tsc --noEmit` (ehr-service, the type gate): clean. Frontend `tsc`
shows only pre-existing errors in untouched files (livekit CSS types,
`DoctorRoundsScreen`, `i18next` types) — none in R11/R12-touched files.

## 5. Before/after reconciliation — 49 S0/S1 findings

Per-sprint closures (merged PRs #19–#30, verified by each sprint's
specs + set-diffs): R1 foundation (S-003, S-004, RES-003/004/007,
P-001, O-002) · R2 authz/disclosure (S-001, S-002, B-011, P-002,
I-017) · R3 BCMA/payments (UX-001, UX-002, P-005, S-012) · R4 allergy/
interaction gates (B-001, F-005, E2E-001/003 legs) · R5 dosing/mortality
(B-002/003/004/005/008/009/013, FX-027) · R6 research scrub (RES-001/
002/004/006) · R7 interop integrity (I-002/003/004/005, I-012, I-013-lab,
I-018, B-007) · R8 offline/security (O-001, REL-001/002, S-006/007) ·
R9 clinical hardening (B-016, F-003, E2E-002, UX-004, P-008, P-004,
P-009, REL-003/004, B-017, S-011, E2E-007, P-006) · R9 also recorded R-005 as OPEN hygiene · R10
DAK (B-006, B-015, R-004) · R11 claims (R-006, R-001, I-008, I-016,
Q-003). Full hazard-by-hazard evidence lives in
`remediation/SAFETY_CASE_HAZARD_LOG.md`.

**45 of 49 S0/S1 closed and verified. 4 deliberately open, carried
forward with documented reasons (not silently dropped):**

| Open item | Status | Why not closed |
|---|---|---|
| B-012 CDPA erasure | OPEN (DEFERRED) | Written 10-store design only; no purge pipeline built |
| E2E-008 deletion residue | OPEN (DEFERRED) | Same design entry; deactivation stays status-flip-only |
| B-018 PDMP integration | OPEN | Local MME/heuristic scorer only; no counterparty integration exists |
| R-005 mock-EHR hygiene | OPEN | Mock entry ships in `dist/` but prod starts `main.js` only; removal/default-OFF gate never implemented |

The track is therefore **not "100% complete"** — it is 45/49 with four
named, reasoned deferrals plus standing gates: native-speaker clinical
review (`NEEDS_CLINICAL_REVIEW.md`, incl. R9 dosing vocab and R5
pharmacist sign-offs), SNOMED affiliate licensing (I-009), and SaMD
determination by a qualified reviewer (Q-003 hazard log is input only).

Note (not re-litigated here): a landing-page content pass outside this
track's original scope found and fixed internal number contradictions
(module/AI-capability/language counts) on 2026-12-14 (PR #30, merged).
It exists; R12 takes no position on it beyond noting the merge.

## 6. What R12 changed (diff surface)

- `services/ehr-service/src/services/kaplan-meier.service.spec.ts`:
  four mutation-killing tests (Q-001). No production-code change.
- `remediation/R12_FINAL_REPORT.md`: this file.
- Nothing else. No secrets touched, added, or rotated (sweep clean).
- Full-suite set-diff vs the R10-verified baseline: failing sets
  byte-identical (36 pre-existing suites in unrelated domains — the
  same stale-schema/stale-mock/stale-signature classes the audit
  catalogued; zero suites import R12-touched code). The suite is still
  red on pre-existing staleness — no sprint made it redder, and R12 did
  not attempt to green it (that would be a fix sprint, not this one).
