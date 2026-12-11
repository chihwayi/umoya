// R5 / FX-027 (B-014) — THE single EHR-side Framingham CVD-risk mechanism.
//
// One implementation (R5 lesson 2): the Framingham ATP III points-table
// algorithm (Wilson et al., Circulation 1998; NIH ATP III executive summary,
// JAMA 2001) with local mmol/L inputs converted to the tables' mg/dL.
// Mirrored by services/cdss-service framingham_points.py logic; the
// reference vectors in r5-cvd-risk.spec.ts are asserted on BOTH sides
// (cross-validated parity). The old TS hand-table with its dead cap is
// replaced by this module; the dead cap is gone because the top category is
// honestly covered (>=30%). NO validated claim: output is an unvalidated
// estimate with a mandatory disclaimer — validation against Framingham's
// published tables (or WHO/ISH/SCORE2 if adopted) is recorded in
// NEEDS_CLINICAL_REVIEW.md as a human gate.

export interface FraminghamInputs {
  age: number | null | undefined;
  gender: string | null | undefined;
  smoker: boolean | null | undefined;
  /** Systolic BP in mmHg. */
  sbp: number | null | undefined;
  /** Whether SBP is on treated hypertension. */
  treated: boolean | null | undefined;
  /** Total cholesterol in mmol/L (local lab unit). */
  totalCholesterolMmolL: number | null | undefined;
  /** HDL in mmol/L (local lab unit). */
  hdlMmolL: number | null | undefined;
}

export interface FraminghamResult {
  points: number;
  /** 10-year hard-CHD risk percent; 30 means ">=30%" (ATP III top band). */
  riskPercent: number;
  label: string;
  riskCategory: 'low' | 'moderate' | 'high';
  disclaimer: string;
}

const MMOL_TO_MGDL_CHOL = 38.67;

export const CVD_ESTIMATE_DISCLAIMER =
  'Unvalidated estimate — not for triage or clinical decision-making. ' +
  'Framingham ATP III points-table approximation; not validated against published tables in this population.';

function band(value: number, cuts: Array<[number, number]>): number {
  for (const [limit, pts] of cuts) {
    if (value < limit) return pts;
  }
  return cuts[cuts.length - 1][1];
}

function ageBand(age: number, table: number[]): number {
  // table: points for 20-34, 35-39, 40-44, 45-49, 50-54, 55-59, 60-64, 65-69, 70-74, 75-79
  if (age < 20 || age > 79) throw new Error(`Framingham ATP III is validated for ages 20-79, got ${age}`);
  if (age < 35) return table[0];
  if (age < 40) return table[1];
  if (age < 45) return table[2];
  if (age < 50) return table[3];
  if (age < 55) return table[4];
  if (age < 60) return table[5];
  if (age < 65) return table[6];
  if (age < 70) return table[7];
  if (age < 75) return table[8];
  return table[9];
}

function tcBand(tcMgdl: number, age: number, table: number[][]): number {
  // rows: <160, 160-199, 200-239, 240-279, >=280; cols: 20-39..70-79
  const row = tcMgdl < 160 ? 0 : tcMgdl < 200 ? 1 : tcMgdl < 240 ? 2 : tcMgdl < 280 ? 3 : 4;
  const col = age < 40 ? 0 : age < 50 ? 1 : age < 60 ? 2 : age < 70 ? 3 : 4;
  return table[row][col];
}

function smokerBand(age: number, table: number[]): number {
  const col = age < 40 ? 0 : age < 50 ? 1 : age < 60 ? 2 : age < 70 ? 3 : 4;
  return table[col];
}

const MEN_TC = [
  [0, 0, 0, 0, 0],
  [4, 3, 2, 1, 0],
  [7, 5, 3, 1, 0],
  [9, 6, 4, 2, 1],
  [11, 8, 5, 3, 1],
];
const WOMEN_TC = [
  [0, 0, 0, 0, 0],
  [4, 3, 2, 1, 1],
  [8, 6, 4, 2, 1],
  [11, 8, 5, 3, 2],
  [13, 10, 7, 4, 2],
];
const MEN_SMOKER = [8, 5, 3, 1, 1];
const WOMEN_SMOKER = [9, 7, 4, 2, 1];
const MEN_SBP_TREATED = [0, 1, 2, 2, 3];
const MEN_SBP_UNTREATED = [0, 0, 1, 1, 2];
const WOMEN_SBP_TREATED = [0, 3, 4, 5, 6];
const WOMEN_SBP_UNTREATED = [0, 1, 2, 3, 4];

function hdlPoints(hdlMgdl: number): number {
  if (hdlMgdl >= 60) return -1;
  if (hdlMgdl >= 50) return 0;
  if (hdlMgdl >= 40) return 1;
  return 2;
}

function sbpPoints(sbp: number, treated: boolean, table: number[]): number {
  if (sbp < 120) return table[0];
  if (sbp < 130) return table[1];
  if (sbp < 140) return table[2];
  if (sbp < 160) return table[3];
  return table[4];
}

const MEN_RISK: Array<[number, number]> = [
  [0, 1], [5, 2], [7, 3], [8, 4], [9, 5], [10, 6], [11, 8], [12, 10],
  [13, 12], [14, 16], [15, 20], [16, 25], [17, 30],
];
const WOMEN_RISK: Array<[number, number]> = [
  [9, 1], [13, 2], [15, 3], [16, 4], [17, 5], [18, 6], [19, 8],
  [20, 11], [21, 14], [22, 17], [23, 22], [24, 27], [25, 30],
];

function riskLookup(points: number, table: Array<[number, number]>): { percent: number; label: string } {
  if (points < table[0][0]) return { percent: 1, label: '<1%' };
  for (let i = 0; i < table.length; i++) {
    if (points < table[i][0]) return { percent: table[i - 1][1], label: `${table[i - 1][1]}%` };
    if (points === table[i][0]) return { percent: table[i][1], label: table[i][1] >= 30 ? '>=30%' : `${table[i][1]}%` };
  }
  return { percent: 30, label: '>=30%' };
}

export function framinghamRisk(input: FraminghamInputs): FraminghamResult {
  const missing: string[] = [];
  if (input.age === null || input.age === undefined || !Number.isFinite(input.age)) missing.push('age');
  if (!input.gender) missing.push('gender');
  if (input.smoker === null || input.smoker === undefined) missing.push('smoker');
  if (input.sbp === null || input.sbp === undefined || !Number.isFinite(input.sbp)) missing.push('sbp');
  if (input.treated === null || input.treated === undefined) missing.push('treated');
  if (input.totalCholesterolMmolL === null || input.totalCholesterolMmolL === undefined || !Number.isFinite(input.totalCholesterolMmolL)) missing.push('totalCholesterol');
  if (input.hdlMmolL === null || input.hdlMmolL === undefined || !Number.isFinite(input.hdlMmolL)) missing.push('hdl');
  if (missing.length > 0) {
    throw new Error(`Framingham estimate requires real inputs — insufficient data: missing ${missing.join(', ')} (no silent defaults)`);
  }
  const female = /^(female|f)$/i.test(String(input.gender).trim());
  const tcMgdl = (input.totalCholesterolMmolL as number) * MMOL_TO_MGDL_CHOL;
  const hdlMgdl = (input.hdlMmolL as number) * MMOL_TO_MGDL_CHOL;
  const points =
    ageBand(input.age as number, female ? [ -7, -3, 0, 3, 6, 8, 10, 12, 14, 16 ] : [ -9, -4, 0, 3, 6, 8, 10, 11, 12, 13 ]) +
    tcBand(tcMgdl, input.age as number, female ? WOMEN_TC : MEN_TC) +
    (input.smoker ? smokerBand(input.age as number, female ? WOMEN_SMOKER : MEN_SMOKER) : 0) +
    hdlPoints(hdlMgdl) +
    sbpPoints(input.sbp as number, !!input.treated, female ? (input.treated ? WOMEN_SBP_TREATED : WOMEN_SBP_UNTREATED) : (input.treated ? MEN_SBP_TREATED : MEN_SBP_UNTREATED));
  const { percent, label } = riskLookup(points, female ? WOMEN_RISK : MEN_RISK);
  return {
    points,
    riskPercent: percent,
    label,
    riskCategory: percent >= 20 ? 'high' : percent >= 10 ? 'moderate' : 'low',
    disclaimer: CVD_ESTIMATE_DISCLAIMER,
  };
}
