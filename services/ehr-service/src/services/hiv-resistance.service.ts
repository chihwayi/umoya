import { BadRequestException, Injectable } from '@nestjs/common';

interface ResistanceInput {
  currentRegimen: string;
  regimenDurationMonths: number;
  recentVl: number;
  previousVl: number | null;
  regimenContains: (drug: string) => boolean;
  vlTrend: 'suppressed' | 'rising' | 'failing' | 'rebounding';
}

type ResistanceRisk = 'low' | 'moderate' | 'high';

const RESISTANCE_RULES = [
  {
    drugClass: 'NNRTI',
    check: (data: ResistanceInput) => data.regimenContains('EFV') || data.regimenContains('NVP'),
    vlTrend: 'failing',
    risk: 'high' as const,
    note: 'Prior NNRTI exposure + virological failure - high K103N/Y181C/E138A resistance probability',
  },
  {
    drugClass: 'NRTI',
    check: (data: ResistanceInput) =>
      (data.regimenContains('3TC') || data.regimenContains('FTC')) && data.regimenDurationMonths >= 3,
    vlTrend: 'failing',
    risk: 'high' as const,
    note: 'M184V emerges rapidly on 3TC/FTC with virological failure',
  },
  {
    drugClass: 'PI',
    check: (data: ResistanceInput) =>
      (data.regimenContains('LPV/r') || data.regimenContains('ATV/r')) && data.regimenDurationMonths >= 24,
    vlTrend: 'rebounding',
    risk: 'moderate' as const,
    note: 'Long-term PI use with rebound VL - PI mutations possible but uncommon with boosted regimen',
  },
  {
    // R5 / FX-016 (B-008): the old rule matched RAL only (and needlessly
    // required 12 months), so DTG failure was invisible and fell through to
    // the hardcoded "low" default. DTG has a high resistance barrier, but
    // failure with emergent INSTI mutations (R263K, G118R) is documented —
    // verify adherence first (WHO EAC pathway), then treat as INSTI failure,
    // not "low risk". Second-generation INSTIs (BIC, CAB) and EVG share it.
    drugClass: 'INSTI',
    check: (data: ResistanceInput) =>
      (data.regimenContains('RAL') ||
        data.regimenContains('EVG') ||
        data.regimenContains('DTG') ||
        data.regimenContains('BIC') ||
        data.regimenContains('CAB')) &&
      data.regimenDurationMonths >= 6,
    vlTrend: 'failing',
    risk: 'high' as const,
    note: 'INSTI failure (DTG included): verify adherence, then test for R263K/G118R (DTG) or N155H/Q148H/K/R (first-generation)',
  },
];

@Injectable()
export class HivResistanceService {
  assessResistance(params: {
    currentRegimen: string;
    regimenDurationMonths: number;
    recentVl: number;
    previousVl: number | null;
  }): {
    nnrtiRisk: ResistanceRisk;
    nrtiRisk: ResistanceRisk;
    piRisk: ResistanceRisk;
    instiRisk: ResistanceRisk;
    overallRisk: ResistanceRisk;
    resistanceTestRecommended: boolean;
    notes: string[];
  } {
    const regimenContains = (drug: string) => params.currentRegimen.toUpperCase().includes(drug.toUpperCase());
    const vlTrend = this.classifyVlTrend(params.recentVl, params.previousVl);
    const input: ResistanceInput = { ...params, regimenContains, vlTrend };
    const risks: Record<string, ResistanceRisk> = { NNRTI: 'low', NRTI: 'low', PI: 'low', INSTI: 'low' };
    const notes: string[] = [];

    for (const rule of RESISTANCE_RULES) {
      if (rule.check(input) && (rule.vlTrend === vlTrend || vlTrend === 'failing')) {
        const current = risks[rule.drugClass];
        if (current === 'low' || (current === 'moderate' && rule.risk === 'high')) {
          risks[rule.drugClass] = rule.risk;
          notes.push(rule.note);
        }
      }
    }

    const riskValues = Object.values(risks);
    const overallRisk: ResistanceRisk = riskValues.includes('high')
      ? 'high'
      : riskValues.includes('moderate') ? 'moderate' : 'low';

    return {
      nnrtiRisk: risks.NNRTI,
      nrtiRisk: risks.NRTI,
      piRisk: risks.PI,
      instiRisk: risks.INSTI,
      overallRisk,
      resistanceTestRecommended: overallRisk === 'high' || params.recentVl > 1000,
      notes,
    };
  }

  private classifyVlTrend(recent: number, previous: number | null): 'suppressed' | 'rising' | 'failing' | 'rebounding' {
    if (recent < 1000) return 'suppressed';
    if (previous === null) return 'failing';
    if (recent > previous * 1.5) return 'failing';
    if (previous < 1000 && recent >= 1000) return 'rebounding';
    return 'rising';
  }

  recommendRegimenSwitch(params: {
    currentRegimen: string;
    resistanceAssessment: ReturnType<HivResistanceService['assessResistance']>;
    isPregnant: boolean;
    creatinine: number | null;
    isThirdLine: boolean;
    /** R5 / FX-016 (B-010): rifamycin co-administration drives DTG 50 mg BID output. */
    onRifampicin?: boolean;
  }): { recommendation: string; rationale: string; requiresSpecialistApproval: boolean } {
    // R5 / FX-015 (B-009): creatinine is a required real input — null/NaN
    // must throw, never silently become a "normal" value that could mask
    // renal impairment behind a TDF-containing recommendation.
    if (
      params.creatinine === null ||
      params.creatinine === undefined ||
      !Number.isFinite(params.creatinine)
    ) {
      throw new BadRequestException(
        'Regimen recommendation requires a validated serum creatinine (mg/dL) — refusing to recommend a backbone without renal data.',
      );
    }
    const creatinine = params.creatinine as number;
    // R5 / FX-016 (B-010): actionable DTG 50 mg twice-daily dosing for
    // rifamycin co-treatment (WHO consolidated guidelines on HIV, 2021:
    // double dolutegravir to 50 mg twice daily with rifampicin), appended to
    // every DTG-containing recommendation. Revert to once daily when the
    // rifamycin stops.
    const withBid = (text: string) =>
      params.onRifampicin && /DTG/i.test(text)
        ? `${text} NOTE: with rifampicin co-treatment, give DTG 50 mg twice daily (not once daily); revert to 50 mg once daily when rifampicin stops.`
        : text;
    if (params.isThirdLine) {
      return {
        recommendation: 'Third-line regimen - refer to National ART Technical Committee',
        rationale: 'Third-line switching requires NATC approval and resistance test results',
        requiresSpecialistApproval: true,
      };
    }

    // R5 / FX-016 (B-010): NNRTI-failure second line is DTG-based, per WHO
    // consolidated guidelines on HIV (2021): dolutegravir with an optimized
    // NRTI backbone is the preferred second-line ART. TDF stays only with
    // acceptable renal function; pregnancy keeps LPV/r per local protocol.
    if (params.resistanceAssessment.nnrtiRisk === 'high' && params.currentRegimen.match(/EFV|NVP/i)) {
      if (params.isPregnant) {
        const backboneA = creatinine > 1.5 ? 'AZT 300mg BD' : 'TDF 300mg OD';
        return {
          recommendation: `${backboneA} + 3TC 300mg OD + LPV/r 400/100mg BD (LPV/r preferred in pregnancy per local protocol)`,
          rationale: `NNRTI failure on first-line in pregnancy. ${creatinine > 1.5 ? 'TDF avoided (creatinine > 1.5).' : ''}`,
          requiresSpecialistApproval: true,
        };
      }
      const backbone = creatinine > 1.5 ? 'AZT+3TC' : 'TDF+3TC';
      return {
        recommendation: withBid(
          `Second-line: ${backbone} + DTG 50mg once daily (preferred per WHO 2021 consolidated guidelines)`,
        ),
        rationale: `NNRTI failure on first-line. Switch to DTG-based second-line with optimized NRTI backbone per current WHO guidance. ${creatinine > 1.5 ? 'TDF avoided (creatinine > 1.5).' : ''}`,
        requiresSpecialistApproval: true,
      };
    }

    // R5 / FX-016 (B-008): confirmed INSTI failure (DTG included) gets an
    // explicit referral-and-test pathway — never the old silent default.
    if (
      params.resistanceAssessment.instiRisk === 'high' ||
      params.resistanceAssessment.instiRisk === 'moderate'
    ) {
      return {
        recommendation: withBid(
          `Suspected INSTI failure on ${params.currentRegimen}: verify adherence, obtain HIV drug-resistance test (DTG: R263K/G118R; first-generation INSTI: N155H/Q148H/K/R), and refer to an HIV specialist — do not continue a failing INSTI regimen without optimization. Resistance risk is ${params.resistanceAssessment.overallRisk}.`,
        ),
        rationale:
          'Confirmed virologic failure on an INSTI. DTG failure is uncommon (verify adherence via the EAC pathway first), but documented — treat as INSTI failure with resistance testing, not as low risk.',
        requiresSpecialistApproval: true,
      };
    }

    if (params.resistanceAssessment.piRisk !== 'low' && params.currentRegimen.match(/LPV|ATV|DRV/i)) {
      return {
        recommendation: 'DRV/r 800/100mg OD + DTG 50mg OD + optimised NRTI backbone (after resistance test)',
        rationale: 'Second-line PI failure. DTG-based third-line after resistance testing. Requires NATC approval.',
        requiresSpecialistApproval: true,
      };
    }

    // R5 / FX-016 (B-008): the default branch echoes the ACTUALLY-ASSESSED
    // risk — it never hardcodes "low". Anything non-low requires a
    // specialist, not a silent continue.
    const assessed = params.resistanceAssessment.overallRisk;
    return {
      recommendation: withBid(
        `Continue current regimen with EAC reinforcement and repeat viral load. Resistance risk is ${assessed}.`,
      ),
      rationale: `No specific switch rule fired; assessed overall resistance risk is ${assessed}. Non-low risk requires specialist review, not a silent continue.`,
      requiresSpecialistApproval: assessed !== 'low',
    };
  }
}
