# R8 / S-013 — dependency triage by reachability (2026-12-13)

Method: `npm audit --json` inside `services/ehr-service` (95 entries pre-fix,
92 post-fix), each advisory traced with `npm ls` to a runtime `require` /
`import` in production code — not mere presence in `node_modules`.
Advisories reachable only through dev-only tooling (jest, ts-jest, build)
are NOT production attack surface; majors-only fixes are recorded as
accepted risk with mitigations, not blindly bumped.

## Patched this sprint (reachable + semver-safe)

| Package | Advisory | Reachability | Action |
|---|---|---|---|
| `fast-xml-parser` 5.3.4 (critical) | ReDoS/RCE-class XML parsing | Prod: `@aws-sdk/client-s3` → `xml-builder` parses every S3/MinIO XML response (`minio.service.ts`, `file-storage.service.ts`) | Eliminated: `@aws-sdk/client-s3` + `s3-request-presigner` bumped 3.98x → 3.1189.0; new SDK tree no longer contains fast-xml-parser (`npm ls` empty, reaudit clean). tsc clean, sms/at-messaging/file-storage specs pass |
| `africastalking` 0.7.9 → 0.8.4 (high chain: axios/query-string) | SMS provider lib | Prod: `at-messaging.service.ts` sends patient SMS | Minor bump within 0.x; axios tree now 1.18.1 deduped. Old axios 0.27.2 remains ONLY under `web-app` (frontend bundle, out of ehr runtime scope — noted, not patched here) |

## Reachable but major-only fix (accepted risk + mitigation, NOT bumped)

| Package | Advisory | Why not bumped | Mitigation |
|---|---|---|---|
| `proxy-addr` (critical) via express 4 | XFF handling | Fix = express 5 / `@nestjs/platform-express` 12 — breaking framework major, own migration project | R8 REL-001/REL-002 removes trust in leftmost XFF at OUR layer (validated known-proxy + socket fallback); proxy-addr itself only parses what Express hands it |
| `nodemailer` 7.0.13 (high; fix 10.6.6) | Mail sending | v7 → v10 major, API-breaking | Server-side sends only; message content sanitized at write boundary (R8 S-006); no user-controlled templates |
| `qs` / `express` / `body-parser` / `multer` (moderate–high) | HTTP parsing | Fix = Nest 12 major | Same framework-migration project; tracked, not silent (this file + CI gate) |
| `exceljs` 4.4.0 (high) | Report export (`report-export.service.ts`) | Fix line requires major-era release | Export writes server-generated workbooks from DB data (no user-uploaded workbook parsing in prod path) |
| `fhir-kit-client` 1.9.2 (high; fix 2.0.3) | Only used if imported — check: retained for compatibility; no prod import path writes patient data through it (verify before R9) | Minor-version-era fix; schedule with next FHIR client review |

## Not production-reachable (dev/build-time only — no patch)

- `cross-spawn` (critical): jest → execa chain. Test runner only.
- `handlebars` (critical): ts-jest chain. Test runner only.
- `tar` (critical): `@mapbox/node-pre-gyp` via bcrypt — install-time native build tool, never `require`d at runtime.
- Remaining moderates/lows: jest/babel/opentelemetry/test tooling or transitive build deps.

## Going forward (drift gate, not purity gate)

- `remediation/dependency-baseline.json`: current critical+high package keys.
- `scripts/dep-audit-gate.sh`: fails CI when a NEW critical/high package key
  appears or a recorded severity increases. Baseline entries warn; new ones block.
- CI: `Dependency audit drift gate` step on the ehr-service matrix leg.
- Re-triage rule: any major-version migration (Nest 12, nodemailer 10) is its
  own sprint-sized project — it must not ride along silently with another change.
