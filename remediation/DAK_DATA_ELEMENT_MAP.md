# DAK Data-Element Map — HIV.A / B7 / D / H (R10 / R-004)

Sample rows requested by audit/01_who_dak.md §B.3, each verified against
the code cited. Deployed content is IG v0.4.4
(`services/ehr-service/who-smart-guidelines/`, 56 Questionnaires +
11 PlanDefinitions + 0 ValueSets); upstream is v1.0.0 — see
`services/ehr-service/who-smart-guidelines/IG_VERSION.md`.

Conventions: `Umoya field` = where the data actually lands;
`FHIR path` = what `toFhir`/mappers emit (or "none"); `Codes` = whether
a WHO ValueSet (or any coded binding) constrains the value.

| DAK element | Umoya field | FHIR path | Codes |
|---|---|---|---|
| HIV.A demographics (name, DOB, sex, contact) | `patients` table columns (`patient.entity.ts`) | `PatientMapper.toFhir` → R4 Patient | identifier systems are facility-local URIs (`http://<tenant>.co.zw`), not WHO values |
| HIV.A coded answers (e.g. `#HIV.A.DE13`) | questionnaire `whoSmartFormData` JSON blobs (`hiv.service.ts:356,533,781`) — stored, never validated against a Questionnaire | none (blob, not mapped) | `answerValueSet: "#HIV.A.DE…"` dangles: 264 distinct fragment refs across deployed Questionnaires, 0 contained and 0 standalone ValueSets; `valueSets` Map in `who-smart-guidelines.service.ts` is dead |
| HIV.B7 test kit + result | `hiv_testing` flow → `services/cdss-service/hiv_testing_algorithm.py` (Zimbabwe national algorithm: Determine → Unigold/First Response → tiebreaker) | no TestingAlgorithm FHIR mapping | kit names are local strings (Determine/Unigold/First Response); algorithm is ZW-national, not a CQL derivation of HIV.B7 DT (alignment by inspection — see B-015 lock-in test) |
| HIV.D clinical stage / VL | `hiv_clinical_visits.viral_load` (+ `viral_load_test_date`); latest-VL subselects in `hiv.service.ts:986,1043` | Observation (generic, uncoded) | staging problems use ICD-10 first-letter sniffing (`code LIKE 'B5%'/'I1%'` patterns in `dhis2.service.ts`) for cascade denominators — not WHO staging ValueSets |
| HIV.H follow-up / HTS partner services | `Questionnaire-HIV.D25OfferVoluntaryPartnerAndFamilyServices.json` present as a form shell | not executed (form shell only; `getSmartForm` renders items, no logic runs) | — |

Coverage: forms 1:1 by filename (56/56, 11/11); executable
data-dictionary binding ~0% (no ValueSet, no CQL, blobs unvalidated).
Full per-element table remains follow-up work; the pattern is uniform.
Nested DT conditions (`text/cql-identifier`, 11 total) are denied
fail-closed by `isActionApplicable` (B-006) until a CQL engine exists.
