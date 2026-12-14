# S-015 — full-history secrets scan triage (R8, 2026-12-13)

Tool: `gitleaks 8.30.1 detect` (no config — default rules).

## Commands (exact)

```bash
# Full history (1373 commits on remediation/r8-security-offline)
gitleaks detect --source . --report-path /tmp/gitleaks-r8.json --report-format json --exit-code 0
# → 1373 commits scanned, 166.56 MB, leaks found: 84

# Current tree (scoped: build caches, dumps, and vendored clinical content excluded;
# full output retained at /tmp/gitleaks-tree.json for audit)
printf 'downloads/**\nbackups/**\ndata/**\nnode_modules/**\n**/node_modules/**\n*.mp4\n*.zip\n' > /tmp/gl-ignore
gitleaks detect --source . --no-git --gitleaks-ignore-path /tmp/gl-ignore \
  --report-path /tmp/gitleaks-tree.json --report-format json --exit-code 0
# → 10.38 GB scanned (dominated by ignored-but-present build caches),
#   leaks found: 14231 (see noise analysis below)
```

## History findings: 84 (all triaged, none confirmed live-in-prod)

| # | Rule | Files | Verdict |
|---|------|-------|---------|
| 29 | `jwt` | `reports/smoke-*.json` (deleted dir, single commit `02910d6a`) | Synthetic identity (`mumu@gmail.com`, role doctor), `exp` Mar 2026 — expired. Owner action: rotate the signing secret **only if** it was ever shared with a real env. |
| 32 | `curl-auth-header` | deleted docs (`TESTING_NEW_FEATURES`, `SNOMED_CT_INTEGRATION`, `History.md`, …) | Self-describing placeholders (`dev_cdss_service_token_change_in_production`, `invalid-token`). No action. |
| 7 | `openai-api-key` | deleted whisper docs (`e3b09b5d`) | Literally `[REDACTED]` in the file. No action. |
| 4 | `generic-api-key` | `services/cdss-service/tests/test_envelope_crypto.py` | Fixed test vectors (`legacy_key` decryption fixture). Synthetic, never live. Recorded as accepted. |
| 1 | `generic-api-key` | `services/cdss-service/tests/conftest.py` | `test_jwt_secret_0123456789` — synthetic. Accepted. |
| 1 | `generic-api-key` | `services/ehr-service/src/test/jest.env.ts` | `test-jwt-secret-with-sufficient-length-…` — synthetic. Accepted. |
| 3 | `generic-api-key` | `ehr-frontend/…/MdsrDashboard.tsx` | `delay_1/2/3_recognition…` — three-delays field names. False positives. |
| 1 | `generic-api-key` | `ehr-frontend/…/HIVEnrollmentModal.tsx` | `reasonHivTestSpouseChildLt5A…` — form field name. False positive. |
| 1 | `generic-api-key` | `mobile-app/ios/Podfile.lock` (deleted dir) | CocoaPods checksum. False positive. |
| 3 | `generic-api-key` | `TIER1_TESTING_PROGRESS.md`, `docs/api/authentication.md`, `docs/who/AUTHENTICATED_TEST_RESULTS.md` | Literally truncated `eyJhbGciOiJIUzI1NiIs…` placeholders. No action. |
| 1 | `generic-api-key` | `.env.example` (`e1203270`, replaced in `a8d197da` with `generate_with_openssl_rand_base64_32`) | Real-looking value `h7X7Tr_3k0-…` — **and the same value is live in this workstation's git-ignored `.env` as `CDSS_ENCRYPTION_KEY`**, so the "example" was a live dev secret pasted into docs. Owner action: rotate on any system that ever used it; the committed placeholder is already safe. |
| 1 | `gcp-api-key` | `mobile-app/android/app/google-services.json` (`7105ec3e`, deleted dir) | `AIza…` key. Both current-tree copies (`mobile/google-services.json`, `mobile/android/app/google-services.json`) now carry empty `current_key` — scrubbed. Owner action: rotate in Firebase console if the project is live. |

## Current-tree findings: 14231 (14,178 noise + 53 real-file)

Noise (all git-ignored, none committed): `mobile/.metro-cache/**` (bundler output),
`__pycache__` (byte-compiled copies of the test vectors above),
`who-smart-guidelines-repos/**.fsh` (WHO clinical content), `.claude/worktrees/**`
(other agents' dirs), `downloads/**`, `backups/**`. Recommendation: keep the
scanner loud (no allowlist added — fail-closed); optionally gitignore
`.metro-cache`/`__pycache__` leftovers.

Real files (53): only the already-accepted test vectors and the field-name
false positives above touch **tracked** files. No live secret is committed in
the current tree.

## Live-format secrets on this workstation (git-ignored, never committed)

`git log --all` confirms `.env`, `services/ehr-service/.env`, `amazon`,
`secrets/gcp-sa-key.json` were **never** committed. They hold live-format
material (Anthropic `sk-ant-…`, OpenAI `sk-…`, LiveKit `LKAPI…`, `atsk_…` token,
AWS `AKIA…` console paste, GCP SA key for `umoya-backend-2026`, the dev
`CDSS_ENCRYPTION_KEY`). Owner actions: keep out of the repo, rotate the
Firebase/AWS keys if exposure is a concern, delete or vault the `amazon` paste.
R8's own scan fixtures introduce nothing new (specs use synthetic ids only).

## Rotation statement

Nothing was rotated in-repo this sprint because nothing live is in-repo:
placeholders and test vectors need no rotation; the history-published CDSS
example key and Firebase key are owner-console actions recorded above.
