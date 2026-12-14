# WHO HIV DAK / IG Version Pin (R10 / R-004)

Canonical IG: `smart.who.int/hiv` (WHO SMART Guidelines — HIV digital
adaptation kit, FHIR R4).

| End | Version | Evidence | Date recorded |
|-----|---------|----------|---------------|
| Latest published (upstream) | **v1.0.0** | smart.who.int/hiv release page — re-verify on every ingestion run (`node scripts/dak-ingest-check.mjs` prints this file's recorded upstream next to the incoming snapshot) | 2026-12-14 |
| Deployed in Umoya | **0.4.4** | all 67 files under `services/ehr-service/who-smart-guidelines/` carry `"version": "0.4.4"`; reference clone `who-smart-guidelines-repos/smart-hiv/sushi-config.yaml` also pins `version: 0.4.4` | 2026-12-14 |

**Status: BEHIND.** The deployed snapshot is the 0.4.4 draft, not the
v1.0.0 release. Treat every DAK-derived behavior as draft-version
behavior until an ingestion run lands v1.0.0 and its diff is dispositioned.

Known semantic gaps at 0.4.4 (see `remediation/DAK_DATA_ELEMENT_MAP.md`):
0 standalone or contained ValueSets for 264 distinct `answerValueSet`
fragment references; no CQL engine (`isActionApplicable` fails closed —
see B-006); decision tables execute nowhere.

## Update process (manual-trigger, scripted diff)

1. Pull the new release (manual): download the vX IG package from
   `smart.who.int/hiv` (or `sushi build` the tagged reference source)
   into a scratch dir, e.g. `/tmp/hiv-ig-v1.0.0/`.
2. Diff (scripted): `node scripts/dak-ingest-check.mjs --new /tmp/hiv-ig-v1.0.0`
   Reports added/removed resources, per-resource version changes,
   condition-language census (how many conditions remain unevaluated
   CQL), and `answerValueSet` coverage old-vs-new.
3. Disposition (human): for every added/removed/changed DT or ValueSet,
   record accept/defer in `remediation/FIXES.jsonl` and update this
   file's deployed row. Do NOT copy files into
   `services/ehr-service/who-smart-guidelines/` without the diff report.
