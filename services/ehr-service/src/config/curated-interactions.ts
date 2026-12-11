// R4 / FX-013 — curated interaction knowledge base (interim, versioned).
//
// CONTEXT: the audit (B-001) found DrugInteractionAnalyzer sensitivity 0.301
// on a 153-pair gold set, with whole classes invisible (serotonin syndrome,
// QT prolongation, rifamycin inductions — incl. the SADC-critical
// rifampicin+dolutegravir TB/HIV pairing). The remediation plan requires a
// licensed or legally-shippable curated knowledge base, which is a LICENSING
// decision, not a technical one — see remediation/DECISIONS_NEEDED.md ("R4
// interaction knowledge-base licence"). This file is the interim curated
// table the enforcement mechanism (services/prescribing-safety.ts) reads, so
// the hard-stop primitive and the normalization layer can ship and be tested
// NOW, with the licensed feed swapped in under this same shape later.
//
// Every entry carries a `source` naming the authoritative reference it was
// drawn from (WHO consolidated HIV guidelines 2024, BNF/Stockley's
// interaction monographs, CredibleMeds QT lists, national TB/HIV
// co-treatment guidance). Anything we could not source lives behind
// safe-fail behaviour in the evaluator, never as a silent "no interaction".
// Reviewer sign-off is a human gate — see remediation/NEEDS_CLINICAL_REVIEW.md.
//
// SHAPE CONTRACT for a future licensed feed: an array of { a, b, severity,
// classes, mechanism, management, source } where a/b are normalized
// ingredient keys (see normalizeDrugName). The evaluator only depends on
// this shape, not on this file's provenance.

export type CuratedSeverity = 'contraindicated' | 'major';

export type InteractionClass =
  | 'rifamycin_induction'
  | 'serotonin_syndrome'
  | 'qt_prolongation'
  | 'chelation'
  | 'anticoagulant_bleed'
  | 'cyp_inhibition'
  | 'hyperkalemia'
  | 'myelosuppression'
  | 'nephro_ototoxic'
  | 'loss_of_effect'
  | 'other';

export interface CuratedInteraction {
  /** Normalized ingredient keys (see normalizeDrugName in prescribing-safety). */
  a: string;
  b: string;
  severity: CuratedSeverity;
  classes: InteractionClass[];
  mechanism: string;
  management: string;
  source: string;
}

const WHO_HIV_2024 =
  'WHO consolidated guidelines on HIV (2024): rifampicin reduces dolutegravir AUC ~54% — double dolutegravir to 50 mg twice daily; avoid nevirapine/lopinavir with rifampicin.';
const BNF_SS =
  "BNF / Stockley's: linezolid is a reversible MAO inhibitor — combination with serotonergic agents (SSRI/SNRI/TCA/triptan/tramadol) risks serotonin syndrome; contraindicated.";
const BNF_QT =
  'BNF / CredibleMeds: additive QT-prolonging combinations risk torsades de pointes; contraindicated/avoid.';
const BNF_GENERIC = "BNF / Stockley's interaction monographs (see source note per entry).";
const WHO_TB_HIV =
  'WHO / national TB-HIV co-treatment guidance: rifamycins induce CYP3A4/UGT — loss of contraceptive/anti-epileptic/ART effect; use non-enzyme-inducing alternatives or dose-adjust per guideline.';

export const INTERACTION_CLASSES: InteractionClass[] = [
  'rifamycin_induction',
  'serotonin_syndrome',
  'qt_prolongation',
  'chelation',
  'anticoagulant_bleed',
  'cyp_inhibition',
  'hyperkalemia',
  'myelosuppression',
  'nephro_ototoxic',
  'loss_of_effect',
  'other',
];

export const CURATED_INTERACTIONS: CuratedInteraction[] = [
  // ── Rifamycin inductions (SADC-critical TB/HIV set) ─────────────────────
  { a: 'rifampicin', b: 'dolutegravir', severity: 'contraindicated', classes: ['rifamycin_induction'], mechanism: 'Rifampicin induces UGT1A1/CYP3A4; dolutegravir AUC reduced ~54%.', management: 'Do NOT co-prescribe at standard dose. If co-treatment is unavoidable, dolutegravir 50 mg twice daily per WHO with viral-load monitoring.', source: WHO_HIV_2024 },
  { a: 'rifampicin', b: 'nevirapine', severity: 'contraindicated', classes: ['rifamycin_induction'], mechanism: 'Rifampicin reduces nevirapine AUC ~58%; high virological-failure risk.', management: 'Avoid. Use efavirenz-based regimen per TB/HIV co-treatment guidance.', source: WHO_HIV_2024 },
  { a: 'rifampicin', b: 'lopinavir', severity: 'contraindicated', classes: ['rifamycin_induction'], mechanism: 'Rifampicin reduces lopinavir levels >75%.', management: 'Avoid or super-boost LPV/r with specialist supervision.', source: WHO_HIV_2024 },
  { a: 'rifampicin', b: 'ethinylestradiol', severity: 'contraindicated', classes: ['rifamycin_induction'], mechanism: 'Enzyme induction markedly reduces combined hormonal contraceptive efficacy.', management: 'Use non-hormonal or non-enzyme-affected contraception.', source: WHO_TB_HIV },
  { a: 'rifampicin', b: 'carbamazepine', severity: 'contraindicated', classes: ['rifamycin_induction'], mechanism: 'Mutual enzyme induction; loss of anti-epileptic and anti-TB effect.', management: 'Avoid combination; seek neurology/infectious-disease review.', source: WHO_TB_HIV },
  { a: 'rifampicin', b: 'phenytoin', severity: 'contraindicated', classes: ['rifamycin_induction'], mechanism: 'Rifampicin accelerates phenytoin clearance; seizure-breakthrough risk.', management: 'Avoid combination; monitor levels if unavoidable.', source: WHO_TB_HIV },
  { a: 'rifampicin', b: 'warfarin', severity: 'major', classes: ['rifamycin_induction', 'anticoagulant_bleed'], mechanism: 'Strong CYP2C9 induction; INR may fall dramatically, then rebound on withdrawal.', management: 'Monitor INR weekly; warfarin dose may need 2–5x increase. Recheck until stable.', source: BNF_GENERIC },
  // ── Serotonin syndrome (audit: entirely invisible) ───────────────────────
  { a: 'linezolid', b: 'fluoxetine', severity: 'contraindicated', classes: ['serotonin_syndrome'], mechanism: 'Linezolid (MAOI) + SSRI blocks serotonin metabolism.', management: 'Contraindicated. Stop SSRI ≥2 weeks before linezolid.', source: BNF_SS },
  { a: 'linezolid', b: 'sertraline', severity: 'contraindicated', classes: ['serotonin_syndrome'], mechanism: 'Linezolid (MAOI) + SSRI blocks serotonin metabolism.', management: 'Contraindicated. Stop SSRI ≥2 weeks before linezolid.', source: BNF_SS },
  { a: 'linezolid', b: 'venlafaxine', severity: 'contraindicated', classes: ['serotonin_syndrome'], mechanism: 'Linezolid (MAOI) + SNRI blocks serotonin metabolism.', management: 'Contraindicated. Stop SNRI before linezolid per washout guidance.', source: BNF_SS },
  { a: 'linezolid', b: 'amitriptyline', severity: 'contraindicated', classes: ['serotonin_syndrome'], mechanism: 'Linezolid (MAOI) + TCA blocks serotonin metabolism.', management: 'Contraindicated.', source: BNF_SS },
  { a: 'linezolid', b: 'sumatriptan', severity: 'contraindicated', classes: ['serotonin_syndrome'], mechanism: 'Linezolid (MAOI) + triptan raises synaptic serotonin.', management: 'Contraindicated.', source: BNF_SS },
  { a: 'tramadol', b: 'fluoxetine', severity: 'contraindicated', classes: ['serotonin_syndrome'], mechanism: 'Tramadol (serotonergic) + SSRI; also CYP2D6 inhibition reduces tramadol activation.', management: 'Avoid combination.', source: BNF_SS },
  // ── QT prolongation (audit: entirely invisible) ──────────────────────────
  { a: 'haloperidol', b: 'erythromycin', severity: 'contraindicated', classes: ['qt_prolongation'], mechanism: 'Additive QT prolongation; torsades de pointes risk.', management: 'Avoid. Obtain baseline ECG; do not combine if QTc >450 ms.', source: BNF_QT },
  { a: 'haloperidol', b: 'amiodarone', severity: 'contraindicated', classes: ['qt_prolongation'], mechanism: 'Additive QT prolongation; torsades de pointes risk.', management: 'Avoid combination.', source: BNF_QT },
  { a: 'amiodarone', b: 'artemether', severity: 'contraindicated', classes: ['qt_prolongation'], mechanism: 'Both prolong QT; risk of fatal arrhythmia in malaria treatment context.', management: 'Avoid. Use alternative antimalarial with ECG monitoring if unavoidable.', source: BNF_QT },
  { a: 'ondansetron', b: 'citalopram', severity: 'contraindicated', classes: ['qt_prolongation'], mechanism: 'Additive QT prolongation.', management: 'Avoid combination; use alternative antiemetic.', source: BNF_QT },
  { a: 'moxifloxacin', b: 'erythromycin', severity: 'contraindicated', classes: ['qt_prolongation'], mechanism: 'Additive QT prolongation (fluoroquinolone + macrolide).', management: 'Avoid. Azithromycin carries lower QT risk if a macrolide is essential.', source: BNF_QT },
  { a: 'chloroquine', b: 'halofantrine', severity: 'contraindicated', classes: ['qt_prolongation'], mechanism: 'Severe additive QT prolongation; fatal arrhythmia risk.', management: 'Contraindicated. Do not combine.', source: BNF_QT },
  // ── PDE5 inhibitor + nitrates ────────────────────────────────────────────
  { a: 'sildenafil', b: 'isosorbide dinitrate', severity: 'contraindicated', classes: ['other'], mechanism: 'Profound vasodilation; severe hypotension risk.', management: 'Contraindicated. Never co-prescribe nitrates with PDE5 inhibitors.', source: BNF_GENERIC },
  { a: 'sildenafil', b: 'nitroglycerin', severity: 'contraindicated', classes: ['other'], mechanism: 'Profound vasodilation; severe hypotension risk.', management: 'Contraindicated.', source: BNF_GENERIC },
  // ── Chelation / loss of effect ───────────────────────────────────────────
  { a: 'dolutegravir', b: 'aluminum hydroxide', severity: 'major', classes: ['chelation', 'loss_of_effect'], mechanism: 'Polyvalent cations chelate dolutegravir; reduced ART absorption.', management: 'Separate by ≥2 h (DTG first) or use non-cation antacid.', source: WHO_HIV_2024 },
  { a: 'meropenem', b: 'valproate', severity: 'contraindicated', classes: ['loss_of_effect'], mechanism: 'Carbapenems markedly reduce valproate levels; seizure risk.', management: 'Contraindicated. Use alternative antibiotic or anti-epileptic.', source: BNF_GENERIC },
  { a: 'clopidogrel', b: 'omeprazole', severity: 'major', classes: ['loss_of_effect', 'cyp_inhibition'], mechanism: 'Omeprazole inhibits CYP2C19 activation of clopidogrel; loss of antiplatelet effect.', management: 'Use alternative PPI (e.g. lansoprazole per local guidance) or antiplatelet review.', source: BNF_GENERIC },
  { a: 'tamoxifen', b: 'paroxetine', severity: 'major', classes: ['loss_of_effect', 'cyp_inhibition'], mechanism: 'Paroxetine inhibits CYP2D6 activation of tamoxifen.', management: 'Avoid potent CYP2D6 inhibitors with tamoxifen.', source: BNF_GENERIC },
  { a: 'codeine', b: 'paroxetine', severity: 'major', classes: ['loss_of_effect', 'cyp_inhibition'], mechanism: 'CYP2D6 inhibition blocks codeine activation to morphine.', management: 'Use non-CYP2D6-dependent analgesia.', source: BNF_GENERIC },
  // ── Anticoagulant bleeding ───────────────────────────────────────────────
  { a: 'warfarin', b: 'aspirin', severity: 'major', classes: ['anticoagulant_bleed'], mechanism: 'Additive bleeding risk: anticoagulation plus platelet inhibition.', management: 'Avoid unless strong indication; lowest aspirin dose with GI protection and INR monitoring.', source: BNF_GENERIC },
  { a: 'warfarin', b: 'ibuprofen', severity: 'major', classes: ['anticoagulant_bleed'], mechanism: 'NSAIDs inhibit platelets, erode GI mucosa, and may raise INR.', management: 'Avoid NSAIDs. Use paracetamol. Monitor INR if unavoidable.', source: BNF_GENERIC },
  { a: 'warfarin', b: 'metronidazole', severity: 'major', classes: ['anticoagulant_bleed', 'cyp_inhibition'], mechanism: 'Metronidazole inhibits CYP2C9; INR can double within days.', management: 'Reduce warfarin ~50% empirically. Check INR every 2–3 days.', source: BNF_GENERIC },
  { a: 'warfarin', b: 'fluconazole', severity: 'major', classes: ['anticoagulant_bleed', 'cyp_inhibition'], mechanism: 'Potent CYP2C9 inhibition; INR may double within 48 h.', management: 'Reduce warfarin dose. Monitor INR every 2–3 days.', source: BNF_GENERIC },
  { a: 'warfarin', b: 'cotrimoxazole', severity: 'major', classes: ['anticoagulant_bleed', 'cyp_inhibition'], mechanism: 'Cotrimoxazole inhibits CYP2C9; significant INR elevation. Common in HIV patients on CTX prophylaxis.', management: 'Monitor INR closely and reduce warfarin dose as needed.', source: BNF_GENERIC },
  // ── Cardiac / CYP ────────────────────────────────────────────────────────
  { a: 'digoxin', b: 'amiodarone', severity: 'major', classes: ['cyp_inhibition', 'other'], mechanism: 'Amiodarone doubles digoxin levels; bradycardia/AV-block risk.', management: 'Reduce digoxin dose 50% on starting amiodarone; monitor levels and ECG.', source: BNF_GENERIC },
  { a: 'simvastatin', b: 'clarithromycin', severity: 'major', classes: ['cyp_inhibition', 'other'], mechanism: 'CYP3A4 inhibition raises statin levels; rhabdomyolysis risk.', management: 'Suspend simvastatin during clarithromycin course or switch statin/antibiotic.', source: BNF_GENERIC },
  { a: 'theophylline', b: 'ciprofloxacin', severity: 'major', classes: ['cyp_inhibition', 'other'], mechanism: 'Ciprofloxacin inhibits CYP1A2; theophylline toxicity risk.', management: 'Reduce theophylline 30–50% or use alternative antibiotic; monitor levels.', source: BNF_GENERIC },
  { a: 'gemfibrozil', b: 'simvastatin', severity: 'contraindicated', classes: ['other'], mechanism: 'Gemfibrozil markedly raises statin exposure; rhabdomyolysis risk.', management: 'Contraindicated. Use alternative lipid-lowering therapy.', source: BNF_GENERIC },
  // ── Renal / metabolic / cytotoxic ────────────────────────────────────────
  { a: 'gentamicin', b: 'furosemide', severity: 'major', classes: ['nephro_ototoxic'], mechanism: 'Additive oto- and nephrotoxicity (aminoglycoside + loop diuretic).', management: 'Avoid if possible; monitor drug levels, renal function, and hearing.', source: BNF_GENERIC },
  { a: 'lithium', b: 'ibuprofen', severity: 'contraindicated', classes: ['other'], mechanism: 'NSAIDs reduce renal lithium clearance; lithium toxicity risk.', management: 'Contraindicated. Use paracetamol; check lithium level urgently if co-prescribed.', source: BNF_GENERIC },
  { a: 'lithium', b: 'hydrochlorothiazide', severity: 'major', classes: ['other'], mechanism: 'Thiazides reduce lithium clearance; toxicity risk.', management: 'Avoid; monitor lithium levels closely if combined.', source: BNF_GENERIC },
  { a: 'azathioprine', b: 'allopurinol', severity: 'contraindicated', classes: ['myelosuppression'], mechanism: 'Allopurinol blocks azathioprine metabolism; severe myelosuppression.', management: 'Contraindicated unless azathioprine reduced to ~25% with specialist supervision.', source: BNF_GENERIC },
  { a: 'methotrexate', b: 'cotrimoxazole', severity: 'contraindicated', classes: ['myelosuppression'], mechanism: 'Additive antifolate myelosuppression; pancytopenia risk.', management: 'Contraindicated. Use alternative antibiotic.', source: BNF_GENERIC },
  { a: 'methotrexate', b: 'ibuprofen', severity: 'contraindicated', classes: ['myelosuppression'], mechanism: 'NSAIDs reduce methotrexate clearance; severe toxicity risk.', management: 'Contraindicated during methotrexate therapy. Use paracetamol only.', source: BNF_GENERIC },
  { a: 'cotrimoxazole', b: 'lisinopril', severity: 'major', classes: ['hyperkalemia'], mechanism: 'Both raise potassium; life-threatening hyperkalemia risk, especially in CKD.', management: 'Monitor potassium within 1 week. Avoid in advanced CKD.', source: BNF_GENERIC },
];
