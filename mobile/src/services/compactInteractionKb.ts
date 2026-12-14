// GENERATED — do not hand-edit.
// R8 / O-007: compact on-device copy of the R4 curated interaction
// table (services/ehr-service/src/config/curated-interactions.ts).
// Regenerate: compile the server sources to /tmp/kbgen and run node /tmp/gen-kb.js
// (command recorded in remediation log). Only the triage fields ship
// on-device (pair, severity, classes, management + source legend); full
// monographs (mechanism text) stay server-side and require connectivity.
// The on-device evaluator (offlineInteractionCheck.ts) ports the
// normalizeDrugName tables verbatim from prescribing-safety.ts at
// generation time — SYNONYMS/SALT_SUFFIXES below are that snapshot.
// Bumped server KB versions MUST regenerate this file: the version
// handshake (GET /cdss/kb-version) marks a mismatched bundle stale and
// offline checks abstain rather than evaluate against old data.
export const INTERACTION_KB_VERSION = "r4.1-interim";

export const KB_SOURCES: Record<string, string> = {
  SRC1: "WHO consolidated guidelines on HIV (2024): rifampicin reduces dolutegravir AUC ~54% — double dolutegravir to 50 mg twice daily; avoid nevirapine/lopinavir with rifampicin.",
  SRC2: "WHO / national TB-HIV co-treatment guidance: rifamycins induce CYP3A4/UGT — loss of contraceptive/anti-epileptic/ART effect; use non-enzyme-inducing alternatives or dose-adjust per guideline.",
  SRC3: "BNF / Stockley's interaction monographs (see source note per entry).",
  SRC4: "BNF / Stockley's: linezolid is a reversible MAO inhibitor — combination with serotonergic agents (SSRI/SNRI/TCA/triptan/tramadol) risks serotonin syndrome; contraindicated.",
  SRC5: "BNF / CredibleMeds: additive QT-prolonging combinations risk torsades de pointes; contraindicated/avoid.",
};

export interface CompactInteraction {
  a: string; b: string;
  severity: 'contraindicated' | 'major';
  classes: string[];
  management: string;
  src: string;
}

export const COMPACT_INTERACTIONS: CompactInteraction[] = [
  { a: "rifampicin", b: "dolutegravir", severity: "contraindicated", classes: ["rifamycin_induction"], management: "Do NOT co-prescribe at standard dose. If co-treatment is unavoidable, dolutegravir 50 mg twice daily per WHO with viral-load monitoring.", src: "SRC1" },
  { a: "rifampicin", b: "nevirapine", severity: "contraindicated", classes: ["rifamycin_induction"], management: "Avoid. Use efavirenz-based regimen per TB/HIV co-treatment guidance.", src: "SRC1" },
  { a: "rifampicin", b: "lopinavir", severity: "contraindicated", classes: ["rifamycin_induction"], management: "Avoid or super-boost LPV/r with specialist supervision.", src: "SRC1" },
  { a: "rifampicin", b: "ethinylestradiol", severity: "contraindicated", classes: ["rifamycin_induction"], management: "Use non-hormonal or non-enzyme-affected contraception.", src: "SRC2" },
  { a: "rifampicin", b: "carbamazepine", severity: "contraindicated", classes: ["rifamycin_induction"], management: "Avoid combination; seek neurology/infectious-disease review.", src: "SRC2" },
  { a: "rifampicin", b: "phenytoin", severity: "contraindicated", classes: ["rifamycin_induction"], management: "Avoid combination; monitor levels if unavoidable.", src: "SRC2" },
  { a: "rifampicin", b: "warfarin", severity: "major", classes: ["rifamycin_induction","anticoagulant_bleed"], management: "Monitor INR weekly; warfarin dose may need 2–5x increase. Recheck until stable.", src: "SRC3" },
  { a: "linezolid", b: "fluoxetine", severity: "contraindicated", classes: ["serotonin_syndrome"], management: "Contraindicated. Stop SSRI ≥2 weeks before linezolid.", src: "SRC4" },
  { a: "linezolid", b: "sertraline", severity: "contraindicated", classes: ["serotonin_syndrome"], management: "Contraindicated. Stop SSRI ≥2 weeks before linezolid.", src: "SRC4" },
  { a: "linezolid", b: "venlafaxine", severity: "contraindicated", classes: ["serotonin_syndrome"], management: "Contraindicated. Stop SNRI before linezolid per washout guidance.", src: "SRC4" },
  { a: "linezolid", b: "amitriptyline", severity: "contraindicated", classes: ["serotonin_syndrome"], management: "Contraindicated.", src: "SRC4" },
  { a: "linezolid", b: "sumatriptan", severity: "contraindicated", classes: ["serotonin_syndrome"], management: "Contraindicated.", src: "SRC4" },
  { a: "tramadol", b: "fluoxetine", severity: "contraindicated", classes: ["serotonin_syndrome"], management: "Avoid combination.", src: "SRC4" },
  { a: "haloperidol", b: "erythromycin", severity: "contraindicated", classes: ["qt_prolongation"], management: "Avoid. Obtain baseline ECG; do not combine if QTc >450 ms.", src: "SRC5" },
  { a: "haloperidol", b: "amiodarone", severity: "contraindicated", classes: ["qt_prolongation"], management: "Avoid combination.", src: "SRC5" },
  { a: "amiodarone", b: "artemether", severity: "contraindicated", classes: ["qt_prolongation"], management: "Avoid. Use alternative antimalarial with ECG monitoring if unavoidable.", src: "SRC5" },
  { a: "ondansetron", b: "citalopram", severity: "contraindicated", classes: ["qt_prolongation"], management: "Avoid combination; use alternative antiemetic.", src: "SRC5" },
  { a: "moxifloxacin", b: "erythromycin", severity: "contraindicated", classes: ["qt_prolongation"], management: "Avoid. Azithromycin carries lower QT risk if a macrolide is essential.", src: "SRC5" },
  { a: "chloroquine", b: "halofantrine", severity: "contraindicated", classes: ["qt_prolongation"], management: "Contraindicated. Do not combine.", src: "SRC5" },
  { a: "sildenafil", b: "isosorbide dinitrate", severity: "contraindicated", classes: ["other"], management: "Contraindicated. Never co-prescribe nitrates with PDE5 inhibitors.", src: "SRC3" },
  { a: "sildenafil", b: "nitroglycerin", severity: "contraindicated", classes: ["other"], management: "Contraindicated.", src: "SRC3" },
  { a: "dolutegravir", b: "aluminum hydroxide", severity: "major", classes: ["chelation","loss_of_effect"], management: "Separate by ≥2 h (DTG first) or use non-cation antacid.", src: "SRC1" },
  { a: "meropenem", b: "valproate", severity: "contraindicated", classes: ["loss_of_effect"], management: "Contraindicated. Use alternative antibiotic or anti-epileptic.", src: "SRC3" },
  { a: "clopidogrel", b: "omeprazole", severity: "major", classes: ["loss_of_effect","cyp_inhibition"], management: "Use alternative PPI (e.g. lansoprazole per local guidance) or antiplatelet review.", src: "SRC3" },
  { a: "tamoxifen", b: "paroxetine", severity: "major", classes: ["loss_of_effect","cyp_inhibition"], management: "Avoid potent CYP2D6 inhibitors with tamoxifen.", src: "SRC3" },
  { a: "codeine", b: "paroxetine", severity: "major", classes: ["loss_of_effect","cyp_inhibition"], management: "Use non-CYP2D6-dependent analgesia.", src: "SRC3" },
  { a: "warfarin", b: "aspirin", severity: "major", classes: ["anticoagulant_bleed"], management: "Avoid unless strong indication; lowest aspirin dose with GI protection and INR monitoring.", src: "SRC3" },
  { a: "warfarin", b: "ibuprofen", severity: "major", classes: ["anticoagulant_bleed"], management: "Avoid NSAIDs. Use paracetamol. Monitor INR if unavoidable.", src: "SRC3" },
  { a: "warfarin", b: "metronidazole", severity: "major", classes: ["anticoagulant_bleed","cyp_inhibition"], management: "Reduce warfarin ~50% empirically. Check INR every 2–3 days.", src: "SRC3" },
  { a: "warfarin", b: "fluconazole", severity: "major", classes: ["anticoagulant_bleed","cyp_inhibition"], management: "Reduce warfarin dose. Monitor INR every 2–3 days.", src: "SRC3" },
  { a: "warfarin", b: "cotrimoxazole", severity: "major", classes: ["anticoagulant_bleed","cyp_inhibition"], management: "Monitor INR closely and reduce warfarin dose as needed.", src: "SRC3" },
  { a: "digoxin", b: "amiodarone", severity: "major", classes: ["cyp_inhibition","other"], management: "Reduce digoxin dose 50% on starting amiodarone; monitor levels and ECG.", src: "SRC3" },
  { a: "simvastatin", b: "clarithromycin", severity: "major", classes: ["cyp_inhibition","other"], management: "Suspend simvastatin during clarithromycin course or switch statin/antibiotic.", src: "SRC3" },
  { a: "theophylline", b: "ciprofloxacin", severity: "major", classes: ["cyp_inhibition","other"], management: "Reduce theophylline 30–50% or use alternative antibiotic; monitor levels.", src: "SRC3" },
  { a: "gemfibrozil", b: "simvastatin", severity: "contraindicated", classes: ["other"], management: "Contraindicated. Use alternative lipid-lowering therapy.", src: "SRC3" },
  { a: "gentamicin", b: "furosemide", severity: "major", classes: ["nephro_ototoxic"], management: "Avoid if possible; monitor drug levels, renal function, and hearing.", src: "SRC3" },
  { a: "lithium", b: "ibuprofen", severity: "contraindicated", classes: ["other"], management: "Contraindicated. Use paracetamol; check lithium level urgently if co-prescribed.", src: "SRC3" },
  { a: "lithium", b: "hydrochlorothiazide", severity: "major", classes: ["other"], management: "Avoid; monitor lithium levels closely if combined.", src: "SRC3" },
  { a: "azathioprine", b: "allopurinol", severity: "contraindicated", classes: ["myelosuppression"], management: "Contraindicated unless azathioprine reduced to ~25% with specialist supervision.", src: "SRC3" },
  { a: "methotrexate", b: "cotrimoxazole", severity: "contraindicated", classes: ["myelosuppression"], management: "Contraindicated. Use alternative antibiotic.", src: "SRC3" },
  { a: "methotrexate", b: "ibuprofen", severity: "contraindicated", classes: ["myelosuppression"], management: "Contraindicated during methotrexate therapy. Use paracetamol only.", src: "SRC3" },
  { a: "cotrimoxazole", b: "lisinopril", severity: "major", classes: ["hyperkalemia"], management: "Monitor potassium within 1 week. Avoid in advanced CKD.", src: "SRC3" },
];

export const KB_SYNONYMS: Record<string, string> = {
  "coumadin": "warfarin",
  "jantoven": "warfarin",
  "acetylsalicylicacid": "aspirin",
  "bactrim": "cotrimoxazole",
  "septrim": "cotrimoxazole",
  "trimethoprim-sulfamethoxazole": "cotrimoxazole",
  "trimethoprim sulfamethoxazole": "cotrimoxazole",
  "rifampin": "rifampicin",
  "dtg": "dolutegravir",
  "efv": "efavirenz",
  "nvp": "nevirapine",
  "lpv": "lopinavir",
  "tylenol": "paracetamol",
  "acetaminophen": "paracetamol",
  "aluminiumhydroxide": "aluminum hydroxide",
  "aluminumhydroxide": "aluminum hydroxide",
  "aluminium hydroxide": "aluminum hydroxide",
  "sodiumvalproate": "valproate",
  "sodium valproate": "valproate",
  "depakine": "valproate",
  "lasix": "furosemide",
  "augmentin": "amoxicillin",
  "co-amoxiclav": "amoxicillin",
  "ventolin": "salbutamol",
  "proair": "salbutamol",
  "prilosec": "omeprazole",
  "lipitor": "atorvastatin",
  "zestril": "lisinopril",
  "prinivil": "lisinopril",
  "glucophage": "metformin",
};

export const KB_SALT_SUFFIXES: string[] = ["hydrochloride","sulfate","sulphate","phosphate","maleate","mesylate","mesilate","tartrate","succinate","besylate","besilate","fumarate","citrate","sodium","potassium","calcium","magnesium","hydrobromide"];

export const KB_ALLERGEN_CLASSES: Record<string, string[]> = {"penicillin":["penicillin","amoxicillin","ampicillin","piperacillin","nafcillin","oxacillin","dicloxacillin","flucloxacillin","augmentin","co-amoxiclav"],"cephalosporin":["cefazolin","cephalexin","cefuroxime","ceftriaxone","cefotaxime","ceftazidime","cefixime","cefepime","cefdinir","cephalosporin"],"carbapenem":["meropenem","imipenem","ertapenem","doripenem"],"sulfonamide":["sulfamethoxazole","trimethoprim-sulfamethoxazole","cotrimoxazole","bactrim","septrin","sulfasalazine","dapsone","sulfonamide"]};

export const KB_BETA_LACTAMS: string[] = ["penicillin","cephalosporin","carbapenem"];
