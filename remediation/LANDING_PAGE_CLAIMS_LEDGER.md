# Landing Page Claims-vs-Reality Ledger

**Scope:** `ehr-frontend/src/pages/LandingPage.tsx` (1730 lines, read in full),
cross-checked against executing backend code — `services/ehr-service/src`
(controllers + services, bodies read, endpoints executed by inspection not
invocation) and `services/cdss-service/*.py`.
**Method:** adversarial. Every brochure claim treated as unproven until traced
to a real handler/service. "It has a UI/endpoint" is not evidence; a read of
what the handler *does* is.
**Date:** 2026-12-16. **Counts spot-checked:** 90 interest options (lines
37–128), 119 module labels (lines 437–557, exactly 119 `label:` entries),
19 aiFeatures (lines 261–376), 6 audience segments, 8 standardsGrid entries,
84 live-feed items (lines 559–644), 8 mobile locales
(`mobile/src/i18n/locales`: af, en, fr, nd, pt, sn, sw, zu).

**Verdict scale:** Accurate / Oversold / Undersold-or-missing.
"Oversold" here means the page says more than the code does (stronger adverb,
implied integration, implied validation). It does not mean the feature is
absent — most oversells below are real features with one unverified clause.

---

## 1. Settled ground (re-verified, not re-litigated)

| # | Claim | Verdict | Evidence |
|---|-------|---------|----------|
| R11 | Wearable/device sync "coming soon" (interest L75, module L492, aiFeature L348–349, audience L167, mortality-adjacent feed L588) | **Accurate — correctly hedged, still consistent** | All five page mentions carry "(coming soon)" / "not available yet — the native phone bridge has not been built". Backend has real staff-recorded infrastructure: `wearable.controller.ts` (`devices`, `readings`, `timeline`, `alerts`, `acknowledge`), `wearable-sync.service.ts` (out-of-range flagging; **3 consecutive abnormal readings in 24h → trend alert verified at service lines 123–149**), `bleAddress` column on `wearable_devices` (registry *field* exists, no BLE pairing/auto-sync). Page never claims auto-sync exists. Do not "resolve" this into a launch claim. |
| Counts | 119+ modules / 8 languages | **Accurate** | 119 `label:` entries L437–557 (counted); 8 locale files in `mobile/src/i18n/locales`. |
| Counts | "25+ AI capabilities" (hero L867, badges L889, modules lede L1387, footer) vs **"40+" (stats band L146)** vs 19 aiFeatures entries | **Oversold — internally inconsistent** | Page contradicts itself: 25+ in four places, 40+ once (stats `value: '40+'`, sub lists 'Risk, forecasting, substitution, adherence, voice, FFD, exposure, RTW'). Only 19 aiFeatures have descriptions. Neither 25 nor 40 is enumerated anywhere. Fix: pick one number, enumerate it, or drop the stat. Recommended: "19 described AI features" or reconcile to a defensible counted list. |
| PDMP | Page makes **zero** PDMP/prescription-monitoring claims (grep PDMP: no hits) | **No finding on page — correctly absent** | Backend `POST cdss/medication/pdmp-check` → `cdss.service.ts:5365 checkPDMP` → sidecar proxy with abstain-fallback (`:5366-5367`), `pdmp_checks` ledger entity with MME column. Per `SAFETY_CASE_HAZARD_LOG.md` B-018 (still OPEN): local MME heuristic, **no counterparty integration**. The page's silence is correct. **Do not add PDMP to the landing page** until B-018 closes. |
| BLE device registry | Page makes **zero** BLE/R11 claims (grep: no hits) | **No finding on page** | Only a `bleAddress` storage column exists server-side. `remediation/CLAIMS.md` C-060 stays quarantined: nothing to fix on the page. |
| DHIS2 wording, mortality badge | See §3 findings F-01 (mortality), F-02 (DHIS2 count), F-08 (DHIS2 "real-time") | **Resolved below — mortality confirmed oversold, DHIS2 mostly accurate with one stale count** | — |

## 2. Hero + proof points (L842–948)

| Claim | Verdict | Evidence |
|-------|---------|----------|
| "AI-first, offline-capable" (L867) | **Accurate** | CDSS hooks fire at triage/prescription/vitals/lab/imaging/nursing (`cdss-hook.service.ts:55+`); hourly risk sweep cron (`cron-risk-sweep.service.ts:22` `@Cron('0 2 * * *')`); `offline-sync` + `conflict-resolution` controllers; offline-first mobile shell. "Offline-capable" is hedged correctly (not "offline-everything"). |
| "FHIR R4, DHIS2, SNOMED CT" (L867) | **Accurate** | `fhir.controller.ts` + `fhir-inbound` (API-key push ingest) + `openmrs-fhir`; `dhis2.controller.ts` (push/events/aggregate/tracker/benchmarks/validate/run-now/subscriptions); SNOMED binding across DTOs + `auto-coding` extract + terminology controller. C-CDA generation real (`ccda.controller.ts`: CCD/discharge/referral/progress-note) — note the standardsGrid says "CDA R2": C-CDA *is* a CDA R2 implementation guide, so acceptable, but "C-CDA" would be the precise term. |
| "multilingual mobile app in 8 languages" (L867, L940–945) | **Accurate** | 8 locale files verified. Web `preferences.controller.ts` allows only en/sn/nd — that is web prefs, not the mobile app; no contradiction, but do not cite web prefs as the 8. |
| "Designed for clinicians in Harare, Johannesburg, Nairobi, Lusaka, Maputo" | **Marketing geography — unprovable, low risk** | No code can prove deployment geography. Standard marketing; leave, but do not extend to "ministries of health across Southern, Eastern, and Western Africa" (footer L1650) without a named deployment. |
| "AI-First CDSS — Real-time, protocol-linked, bedside" (L902) | **Accurate with one nuance** | Point-of-care hooks real; WHO SMART guidelines service wired (`who-smart-guidelines.service.ts`, `clinical_guidelines.py`); dosing calculator + curated interaction tables in `cdss.service.ts:876-896`. "Real-time" = fires during the encounter via hooks, not batch — fair. |
| "HIPAA & FHIR — Audit logs, structured, exportable" (L903) | **Accurate** | `hipaa-audit`, `admin-audit`, `breach-detection` controllers; `report-export` (XLSX/branded PDF/ZIP per bulk check). |
| "SADC + Africa — SADC-first, 8 languages" (L904) | **Accurate** | Traditional-medicine herb-drug controller, SCD crisis protocols (`governed.controller.ts` NCD_CRISIS_PROTOCOLS), PACTR match endpoints (`clinical-trial-matching.controller.ts:11-43`), Ubuntu/SDOH, SORMAS/IHR surveillance, 8 locales. |
| APK download live (L929, href `dl-173-212-195-88.sslip.io/umoya-clinical.apk`) | **Accurate** | `curl -I` returns HTTP 200 `application/vnd.android.package-archive`. |
| "Umoya AI Live Feed / Active" + KPI bars ("Sepsis Risk Score 78%", "ANC Cohort Coverage 94%", "CDSS Alert Precision 91%") (L959–1002) | **Oversold — fake-live styling** | Feed is a static 84-item array (L559–644); no `setInterval`/fetch/websocket drives it; **no "sample/demo/illustrative" disclaimer anywhere in the file** (grep §73–74 output). "Active" badge + precise percentages (91% precision!) present fiction as telemetry. Either wire to real endpoints (`early-warning`, `cascade-analytics`, `ai-performance`) or label "Sample feed". This is the page's single most conversion-corrosive element for technical buyers. |
| "Not an AI chatbot… every alert reaches the right person in real time" (L1149) | **Oversold absolute** | Alert routing real (`alert-delivery`, `critical-alert.gateway.ts`, `nurse-task`), but "every alert … right person" is unprovable. Soften to "routes to the responsible clinician". |

## 3. AI features (19) + mortality core finding

| # | Claim | Verdict | Evidence |
|---|-------|---------|----------|
| F-01 | "Mortality Risk Prediction: Composite **30-day mortality risk** badge on **every patient card** … single **defensible score** with factor breakdown. Critical alerts **deduplicated to once per 6 hours**." (L312–313; also interest L62, audience L162, module L470) | **CONFIRMED OVERSOLD — three false clauses** | `mortality-risk.service.ts` header (R5/FX-017): score is an **"UNVALIDATED COMPOSITE — NOT FOR TRIAGE"**; `thirtyDayMortalityRisk` is **always null** ("the old 30-day probability number is withdrawn … always null"); label shipped to every consumer: `"Unvalidated composite — not for triage. Not a validated mortality prediction."` "Defensible" directly contradicts the code's own label. "Deduplicated to once per 6 hours": **zero matches** for 6h/21600/dedup anywhere in services. "Every patient card": service returns `band: 'unknown'` + `dataState: 'insufficient'` below the completeness floor (age + 2 clinical domains) — badge cannot render a score for thin records. Also note the old triage-list endpoint was deliberately withdrawn (`mortality-risk.controller.ts` comment). Fix: "Unvalidated workload signal (not a mortality prediction), shown only when data is sufficient" — or remove until NEEDS_CLINICAL_REVIEW gates pass. |
| F-02 | "18 aggregate profiles" (L405, L1270, L1276, badges) | **Stale undercount — code has 23** | `dhis2.controller.ts getProfiles()` returns **23** profiles; page cards (L1279–1296) list 18 and omit NTD Regional, Outcome Linkage, Care Gap Closure, Equity Analytics, AI Model Performance. The feature is bigger than claimed. Fix: "23" or "20+". |
| F-03 | "Real-time insurer eligibility" — "AHFoZ tariff-coded itemised claims, X12 837P/835 EDI, remittance import … and **real-time insurer eligibility**" (audience L179); "Real medical-aid eligibility (CIMAS / insurer)" (interest L92) | **CONFIRMED OVERSOLD** | `medical-aid-integration.controller.ts:39-44`: `createEligibility` is literally summarised **"Create eligibility check (stub)"**; service writes a local row `status: 'pending'`, `responsePayload: {}` — **no CIMAS/insurer counterparty call**. Same failure shape as B-018. Meanwhile X12 is genuinely real (`edi-serializer.service.ts`: `generate837PForClaim` with ISA/GS/ST/BHT segments; `parse835` remittance parsing) and AHFoZ tariff lines are real — keep those, drop "real-time eligibility" or mark "eligibility ledger (carrier integration pending)". |
| F-04 | "CSAT/NPS surveys **fire automatically after each visit**" (audience L192) | **Oversold — automaticity unevidenced** | `csat.controller.ts`: `send` / `survey/:token` / `submit` / `stats` all real; but **no trigger from post-visit/encounter-close found** in `post-visit*.service.ts` (only `csat.service.ts` references csat). Manual-send surveys are real; "automatically after each visit" is not traced. Soften to "post-visit CSAT/NPS surveys with trend dashboard". |
| F-05 | "PRO surveys feed the AI risk engine **in real time** — high-risk patients trigger outreach tasks **automatically**" (L166); "score ≥ 70 **automatically** generate a care outreach task" (L354–355) | **Accurate endpoints, automaticity half-traced** | `pro-risk.controller.ts:12` default threshold **70 verified**; `outreach-tasks` + complete endpoints real; `pro-risk-loop.service.ts:11 recalculateRisk` real. Survey-submit→recalculate call chain not traced in this pass — one hop remains. Downgrade "immediate/automatically" to "flags for outreach" until the submit hook is cited, or cite it. |
| F-06 | "Legally valid PDF" e-consent (L366–367) | **Oversold word** | `digital-consent.controller.ts` + MinIO PDF URL (`getConsentPdfUrl`, L45–48) real; finger/stylus capture + encounter attach per description. But software cannot confer **legal** validity (jurisdiction + signature law dependent). Fix: "signed PDF". |
| F-07 | "Reorder suggestions fire automatically — stockouts are **predicted and prevented**" (L336–337) | **Oversold absolute ("prevented")** | Forecasting real (`storeroom` demand/forecast hits, seasonality per description plausible). "Prevented before they affect patient care" guarantees an outcome. Fix: "predicted and flagged". |
| F-08 | DHIS2 "Full **bi-directional** sync … **real-time** event push … **No manual data entry. No export files.** … **Push — Zero Manual Entry**" (L405, L1270, L1311–1317) | **Mostly accurate — bidirectional real, "real-time" needs one qualifier** | Push: `sync/patients`, `events`, `data-values`, `reports/aggregate`, tracker ×3 (encounter/lab/vitals), hourly scheduler (`EVERY_HOUR`) + admin `run-now`. Pull-back: `benchmarks/facility`, `benchmarks/doctor-dashboard`, outlier pull vs DHIS2 values, programme-subscription check — genuinely bidirectional. Tracker push is per-event POST (event-driven, fair to call real-time). "Zero manual entry" = no CSV re-typing, true. Qualifier: aggregate sync is **hourly scheduled + manual run-now**, not streaming — say "scheduled push + per-event tracker push". |
| F-09 | "Paper consent forms are **eliminated**" (L367) | **Oversold absolute** | Module real; elimination depends on facility adoption. "Replace paper forms" suffices. |
| F-10 | "5-sentence AI summary **auto-generated on every patient record open**" + "pattern detection across full care history" (L318–319) | **Accurate** | `clinical-summary.service.ts:112`: exactly `[s1..s5]` rule-based sentences + LLM 2–3-sentence option (L119), cached by data hash (L154–163). "On every open" = served on request/cached — fair. |
| F-11 | "Three consecutive abnormal readings in 24 hours fire a clinical trend alert" (L349); "out-of-range readings are flagged" | **Accurate — exact match** | `wearable-sync.service.ts:123–149`: last-3-in-24h all-flagged → `wearable_trend_alerts` insert with 24h anti-duplication. |
| F-12 | "20%/50% deviation thresholds" + "DHIS2 validation feedback loop & DQA scoring" (L237/L119, audience) | **Accurate — exact match** | `dhis2-validation.service.ts:6-7`: `OUTLIER_THRESHOLD = 0.20`, `OUTLIER_CRITICAL = 0.50`; `getDqaScore` real (`dhis2-validation.service.ts:130`); outliers/history/dqa-score endpoints real. |
| F-13 | "Drug Substitution AI … ranked equivalents with confidence scores, rationale … sourced from CDSS, LLM grounding, protocol rules. Selection logged" (L330–331) | **Accurate** | `drug-substitution.controller.ts` (`suggest`/`select`/`history`); service returns `confidence`, `rationale`, `sourceType: 'rule' | 'llm'` with `ClinicalLlmService` + prompt-boundary guard. |
| F-14 | "Real-Time Queue … via WebSocket … push alert fires the **instant** the nurse calls" (L372–373) | **Accurate** | `queue.gateway.ts:59-61`: `queue_update` broadcast + **`your_turn` emit on `status === 'called'`**; `nurse_queue_update` to nurses room (L66). "Instant" = socket emit on call — fair. |
| F-15 | "Nightly composite risk scores … automatic nurse alerts" (L307–308) | **Accurate** | `@Cron('0 2 * * *')` sweep + NEWS2/vitals/labs/adherence inputs (`early-warning`, `patient-risk-scoring`); nurse-task routing real. |
| F-16 | "Real-time drug interaction checks … sepsis risk scoring … fire during the encounter" (L264–265) | **Accurate with nuance** | Encounter-time hooks real; curated interaction/rifampicin-warfarin/digoxin tables + sepsis protocol content in `cdss.service.ts`; sepsis in `ACUTE_RISK_CATEGORIES`. "Risk scoring" here is rules/composite screening, not a calibrated ML probability — acceptable as worded, but do not upgrade to "AI-predicted sepsis probability" anywhere. |
| F-17 | Safe Harbor "18 PHI identifiers suppressed … token-gated collaborator access" (interest L124, researcher L221, feed L637) | **Accurate** | Research controller/service carry Safe Harbor logic (3-file hit incl. `research.controller.ts`); `research-day` token-gating hit. |
| F-18 | "AI model governance registry — drift detection, fairness, approvals" (L123, researcher L222, module L551) | **Accurate except one phrase** | Drift real (`model-monitoring`, `ai-performance/:modelName/fairness`, parity columns `fairness_age_parity/gender/sdoh` at `model-monitoring.controller.ts:147`); registry cards/history/shadow-eval/promote/rollback real (`model-registry.controller.ts`). But **"equalized odds" has zero code matches** — parity metrics exist, equalized-odds computation does not. Fix the researcher bullet to "demographic parity" only or implement the metric. |
| F-19 | "Programme indicator subscription → EHR alerts" as **roadmap** (L1362–1364); "LLM-generated report narrative" as roadmap; "DATIM MER v3" as roadmap | **Roadmap labels honest — except the first is already built (undersold!)** | `programme-subscriptions` CRUD + `check` endpoints real (`dhis2.controller.ts:238-263`). Move to shipped or mark "beta". LLM narrative + MER v3 correctly labelled roadmap — keep. |
| F-20 | "HIV/PMTCT cascade analytics with **90-90-90** funnel" (L235) vs "HIV **95-95-95** cascade dashboards" (L113, feed L639) | **Internally inconsistent** | Both appear. `hiv-cascade.service.ts` carries TX_CURR/TX_PVLS/HTS codes (DATIM real). Pick 95-95-95 (current WHO/PEPFAR target) everywhere. |
| F-21 | "Mobile clinical reports for M&E officers (offline + **WhatsApp share**)" (L125); "Universal export (branded PDF, XLSX, CSV, monthly bundle)" (L126); "Outcome linkage" (L127) | **Accurate** | WhatsApp share hit (`main.ts` + messaging surface); report-export XLSX/ZIP hit; `outcome-linkage.controller.ts` real. |
| F-22 | Telemedicine "video consultations … in a single integrated workflow" (L294–295) | **Accurate** | `telemedicine.controller.ts` + `telemedicine.gateway.ts` + Daily.co `telemedicine-webhook` (callbacks/getEvents/retry) — real video provider integration, not a stub. |
| F-23 | "Ambient Voice AI" (module L478); transcription→PostVisit pipeline | **Accurate** | `ambient.controller.ts` (sessions) + `ambient.gateway.ts` + `transcription.controller.ts:37 @Post('whisper')` → Whisper API/local (`transcription.service.ts:53-60`) → persisted to PostVisit (`:152-155 ingestTranscriptionResult`). Real pipeline. |
| F-24 | Standards details: LOINC / RxNorm / ICD-10-CM+PCS / HL7 v2 ADT-ORU-ORM / "CDA R2" / "18 PHI" | **Accurate (terminology notes)** | LOINC (`terminology.controller.ts`), RxNorm (pharmacy DTOs), ICD-10-PCS mapping (`fhir/mappers/procedure.mapper.ts`), HL7 ADT/ORU/ORM + NHLS bridge, C-CDA (see §2 note — prefer "C-CDA"). |
| F-25 | "In-app bill payment (EcoCash / OneMoney)" (L77); mobile-money breadth (L185) | **Accurate** | `mobile-money.controller.ts:64-88`: M-Pesa/EcoCash/Airtel callbacks + Flutterwave; `in-app-payment` controller real. |
| F-26 | SADC-specific AI bundle: herb-drug alerts, sickle-cell triage, PACTR matching, Ubuntu SDOH, IHR Annex 2 (L301–302) | **Accurate** | `traditional-medicine`, `scd` + governed SCD VOC crisis protocols, `clinical-trial-matching` PACTR endpoints, `sdoh`, `surveillance` (SORMAS + IHR Annex-2 hits). Strongest differentiating section — keep. |

## 4. Modules grid (119 labels, L438–556) + interest options (90, L38–127)

**Method:** every label normalised and matched against controller/service/entity
filenames + content grep (§bulk-check output). **Result: all 119 labels map to
real executing code** (examples: ED→`ed.controller.ts`, SCD→`scd.controller.ts`,
lab narratives→`lab-narrative.controller.ts`, CathLab→`cathlab*.controller.ts`,
X12→`edi-serializer.service.ts`, partograph→`maternity.service.ts`,
cold-chain→`storeroom`, CAAZ→`aviation-medicine.service.ts`, EPDS→`perinatal-mental-health`,
Bayley→`nicu-followup`, SBE/CHD→paeds-cardiology surface, RTW/FFD→`oem-surveillance`,
MDSR→`mdsr`+`maternal-mortality`, DATIM→`datim-mer`, ZiG→currency surface,
theatre→`theatre.controller.ts`, CSAT→`csat.controller.ts`, QR→checkin,
ward-round→`ward-round`, conflict-resolution→`conflict-resolution.controller.ts`,
NCD bridge→`ncd-comorbidity`). The grid is a **label-only list making no
efficacy claims**, so bulk verdict: **Accurate as an inventory**. Two corrections:
(a) only "Wearable Sync (coming soon)" is hedged — correct; (b) module-count
badges elsewhere ("25+"/"40+") are the inconsistency (§1), not the grid.

**Interest options (90):** same mapping — every option traces to a controller or
honest coming-soon marker except the two flagged in F-03 (L92 eligibility) and
the count language. Specialty-demonstrating options (HBOT, CAAZ, Bayley, SBE
prophylaxis, VMMC, DATIM MER codes, EQA, AMS, Safe Harbor, governance) all hit
real code — this list is the page's best evidence of breadth and is **accurate**.

**Live-feed items (84):** content topics map to real modules, but the *feed
itself* is static markup presented as live (§2 "Live Feed" row). Content
accurate, container oversold.

## 5. Audiences + standards + footer

- **Clinicians (L154–169):** mortality badge bullet inherits F-01 (oversold);
"Specialty-specific … and 6 more" vague but grid substantiates; wearable bullet
honest; "Real-time doctor-nurse coordination" via gateways — accurate.
- **Private clinics (L176–193):** inherits F-03 (eligibility) and F-04 (CSAT
auto). AHFoZ/X12/EcoCash/OneMoney/ZiG/theatre/SaaS/MCAZ/notification/enforcer/
gating/multi-tenant/cross-facility/storeroom/portal — all traced. "Remittance
import, aged claims" — 835 parsing real, keep.
- **Compliance (L200–208):** "Zimbabwe CDPA 2021 — 18-control register, POTRAZ
72-hour breach notification, per-patient consent" — CDPA controller + POTRAZ +
consent-records hits verified. **Accurate** (strongest trust section).
- **Researchers (L214–222):** inherits F-18 equalized-odds fix. Safe Harbor +
token-gating accurate.
- **NGOs (L228–242):** inherits F-02 (18→23), F-20 (90→95), "2G/3G" (L242) is
aspirational connectivity marketing — untestable, low risk, keep or soften to
"low-bandwidth tolerant". DATIM codes (TX_CURR, TX_PVLS, HTS_TST, HTS_SELF,
TB_PREV, PMTCT, VMMC) verified in `hiv-cascade.service.ts` + `datim-mer` —
**accurate and impressive**.
- **Health IT (L248–256):** FHIR/CRVS-webhook/referral-nodemailer-fallback/
webhook-streaming/per-DB isolation all hit — **accurate**, including the honest
"fallback" wording.
- **Standards grid (L380–434):** accurate subject to the C-CDA note (§2) and
F-02/F-18.
- **Footer (L1637–1726):** inherits count inconsistency (§1). Platform/Clinical
lists mirror the grid — accurate.

## 6. Undersold — add to landing page (ranked by differentiation)

Real, executing, valuable capabilities with **no landing-page presence**:

1. **Pharmacogenomics (PGx) prescribing** — `pgx.controller.ts`
(`patient/:id/profile|alerts`, `check`): gene-drug interaction checking. Almost
no African EHR markets this. *Highest differentiation.*
2. **Federated learning rounds** — `federated-learning.controller.ts`
(`round`, `submit`, logs): multi-site model training without data leaving the
facility. Direct answer to "where does our data go?" objections.
3. **DICOM imaging + AI review + WADO** — `dicom.controller.ts`
(`dicom-series`, `ai-review`, `wado/...`, `upload-dicom`): PACS-adjacent
imaging with AI read. Page says "Lab + Radiology" but never imaging AI.
4. **SORMAS-compatible outbreak surveillance + IHR Annex 2** —
`surveillance/` (sormas-sync-log, `outbreak.controller.ts`, `vhf`,
`one-health`): cross-border epidemic reporting. Proof of the "ministries of
health" footer claim — currently asserted without evidence on-page.
5. **USSD/SMS access for low-connectivity care** — `ussd.controller.ts`
(`ussd` + `sms`), `at-messaging` (USSD callbacks, campaigns): the real answer
to "2G/3G". More convincing than the connectivity adjective.
6. **Whisper transcription → PostVisit AI pipeline** — recorded audio to
SOAP/transcript persisted into the post-visit session. The "Ambient Voice AI"
module is listed but this concrete pipeline is never described.
7. **Streaming differential diagnosis (SSE)** — `streaming-diagnosis`
(`streamDifferential`): token-streamed DDx. Distinctive AI theatre that is real.
8. **BCMA + anesthesia + blood-bank + bed-management + biomedical-equipment**
— closed-loop meds administration, theatre-adjacent safety, transfusion chain.
Patient-safety buyers care; page buries them as grid labels only.
9. **Programme-indicator subscriptions with DHIS2 check** (F-19) — already
shipped, currently mislabelled roadmap. Move to shipped with one line.
10. **Travel-medicine/yellow-fever, dental, dietary, palliative, geriatrics,
pulmonology/nephrology/neurology/dermatology, PGx-adjacent prior-auth,
medication-safety/history, smart-scheduling/registration-intelligence,
lab-critical-alert routing, imaging turnaround analytics, practice/tax/currency
(ZiG) ops stack** — depth proof for the "119" number; fold 3–5 into the
specialties narrative, not the grid.
11. **23 (not 18) DHIS2 profiles** — free upgrade to the biggest number on the
page (F-02).

## 7. Required page edits (acceptance list)

1. Mortality block (L312–313, L62, L162, L470): remove "30-day", "defensible",
"once per 6 hours", "every patient card"; state unvalidated-composite status
or remove until review gates pass. **Blocks trust; do first.**
2. Stats band L146: resolve 40+ vs 25+ (one enumerated number).
3. Eligibility (L92, L179): drop "real-time"/"Real" or mark carrier-pending.
4. Live feed: add "Sample feed" label or wire to real endpoints; drop or source
the "91% precision" KPI.
5. DHIS2: 18→23; qualify aggregate sync as scheduled + per-event tracker push.
6. Researcher bullet: drop "equalized odds" or implement it.
7. CSAT (L192): drop "automatically after each visit" or cite the trigger.
8. PRO loop (L166/L355): soften "immediate/automatically" or cite submit hook.
9. Consent (L367): "legally valid PDF" → "signed PDF".
10. Inventory (L337): "prevented" → "flagged before they affect care".
11. Funnel: 90-90-90 → 95-95-95 (L235).
12. Standards grid: "CDA R2" → "C-CDA".
13. Move programme-subscriptions to shipped (§6.9); add 2–4 items from §6.1–6.6.

*Auditor's note: breadth is real — ~277 controllers behind 119 labels, and the
page's most checkable specifics (3-in-24h trend alert, 20%/50% outlier gates,
70-point PRO threshold, 5-sentence summaries, `your_turn` socket emit, X12
segments, hourly DHIS2 cron, 8 locale files, live APK) all verified. The
oversells are concentrated in five adverbs/phrases (30-day, defensible,
real-time-eligibility, automatically, legally, prevented) plus self-contradicting
counts — a copy-editing pass, not an architecture problem. Except mortality:
that one is substantive.*
