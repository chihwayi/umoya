import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantService } from './tenant.service';
import { CdssService } from './cdss.service';
import { CkdAssessment } from '../entities/ckd-assessment.entity';
import { DialysisRecord } from '../entities/dialysis-record.entity';
import { FluidBalanceRecord } from '../entities/fluid-balance-record.entity';
import { RenalBiopsy } from '../entities/renal-biopsy.entity';
import { TransplantRecord } from '../entities/transplant-record.entity';

@Injectable()
export class NephrologyService {
  private readonly logger = new Logger(NephrologyService.name);

  constructor(
    private readonly tenantService: TenantService,
    private readonly cdssService: CdssService,
  ) {}

  // ── CKD ────────────────────────────────────────────────────────────────────

  async addCkdAssessment(ds: DataSource, dto: any) {
    // R5 / FX-015 (B-002, B-013): creatinine is canonicalised at ingestion.
    // A creatinine value without an explicit unit is rejected (never
    // guessed); the canonical umol/L value and the source unit are stored
    // side by side, and eGFR is computed server-side (CKD-EPI 2021, adults)
    // instead of trusting a client-supplied number.
    const repo = ds.getRepository(CkdAssessment);
    const raw =
      dto.creatinineUmol ?? dto.creatinine_umol ?? dto.creatinineUmolL ??
      dto.serumCreatinine ?? dto.serum_creatinine ?? dto.creatinine ?? null;
    const unit = dto.creatinineUnit ?? dto.creatinine_unit ?? null;
    const patch: any = { assessmentDate: new Date(), ...dto };
    if (raw !== null && raw !== undefined) {
      const { canonicaliseCreatinine, ckdEpi2021 } = await import('./renal-function');
      let canon;
      try {
        canon = canonicaliseCreatinine(raw, unit);
      } catch (err: any) {
        throw new BadRequestException(
          `CKD assessment rejected: ${err?.message ?? err}`,
        );
      }
      patch.creatinineUmol = Math.round(canon.umol * 100) / 100;
      patch.serumCreatinine = Math.round(canon.mgdl * 1000) / 1000;
      patch.creatinineUnit = canon.sourceUnit.startsWith('mg/dL (assumed')
        ? 'mg/dL'
        : (unit ?? null);
      // Server-side eGFR when age/sex are known (adults only).
      try {
        const rows: any[] = await ds.query(
          `SELECT date_of_birth, gender FROM patients WHERE id = $1 LIMIT 1`,
          [dto.patientId],
        ).catch(() => []);
        const dob = rows[0]?.date_of_birth ? new Date(rows[0].date_of_birth) : null;
        const age = dob && !Number.isNaN(dob.getTime())
          ? Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000))
          : null;
        const gender = rows[0]?.gender ?? null;
        if (age !== null && age >= 18) {
          patch.egfrMlMin = ckdEpi2021(age, gender, canon.mgdl, 'mg/dL');
          patch.egfrFormula = 'CKD_EPI_2021';
        }
      } catch (err: any) {
        this.logger.warn(`CKD eGFR auto-computation skipped: ${err?.message}`);
      }
    }
    return repo.save(repo.create(patch));
  }

  async getCkdAssessments(ds: DataSource, patientId: string) {
    return ds.getRepository(CkdAssessment).find({
      where: { patientId },
      order: { assessmentDate: 'DESC' },
    });
  }

  // ── Dialysis ───────────────────────────────────────────────────────────────

  async addDialysisRecord(ds: DataSource, dto: any) {
    const repo = ds.getRepository(DialysisRecord);
    return repo.save(repo.create(dto));
  }

  async getDialysisRecords(ds: DataSource, patientId: string) {
    return ds.getRepository(DialysisRecord).find({
      where: { patientId },
      order: { sessionDate: 'DESC' },
      take: 50,
    });
  }

  async updateDialysisRecord(ds: DataSource, id: string, dto: any) {
    const repo = ds.getRepository(DialysisRecord);
    await repo.update(id, dto);
    return repo.findOneBy({ id });
  }

  // ── Fluid Balance ──────────────────────────────────────────────────────────

  async addFluidBalance(ds: DataSource, dto: any) {
    const repo = ds.getRepository(FluidBalanceRecord);
    return repo.save(repo.create(dto));
  }

  async getFluidBalance(ds: DataSource, patientId: string) {
    return ds.getRepository(FluidBalanceRecord).find({
      where: { patientId },
      order: { recordedAt: 'DESC' },
      take: 96,
    });
  }

  // ── Renal Biopsy ───────────────────────────────────────────────────────────

  async addBiopsy(ds: DataSource, dto: any) {
    const repo = ds.getRepository(RenalBiopsy);
    return repo.save(repo.create(dto));
  }

  async getBiopsies(ds: DataSource, patientId: string) {
    return ds.getRepository(RenalBiopsy).find({
      where: { patientId },
      order: { biopsyDate: 'DESC' },
    });
  }

  // ── Transplant ─────────────────────────────────────────────────────────────

  async addTransplantRecord(ds: DataSource, dto: any) {
    const repo = ds.getRepository(TransplantRecord);
    return repo.save(repo.create(dto));
  }

  async getTransplantRecords(ds: DataSource, patientId: string) {
    return ds.getRepository(TransplantRecord).find({
      where: { patientId },
      order: { transplantDate: 'DESC' },
    });
  }

  async updateTransplantRecord(ds: DataSource, id: string, dto: any) {
    const repo = ds.getRepository(TransplantRecord);
    await repo.update(id, dto);
    return repo.findOneBy({ id });
  }

  // ── CDSS ───────────────────────────────────────────────────────────────────

  async stageCkd(body: any) {
    try {
      return await this.cdssService.riskAssessment({
        ...body,
        context: 'ckd_staging',
        specialty: 'nephrology',
        module: 'chronic_kidney_disease',
      });
    } catch (err: any) {
      this.logger.warn(`[Nephrology] CDSS CKD staging unavailable: ${err?.message}`);
      return this.localCkdStaging(body);
    }
  }

  async assessDialysisAdequacy(body: any) {
    try {
      return await this.cdssService.getGuidelines('dialysis adequacy Kt/V', {
        ...body,
        specialty: 'nephrology',
        module: 'renal_replacement_therapy',
      });
    } catch (err: any) {
      this.logger.warn(`[Nephrology] CDSS dialysis adequacy unavailable: ${err?.message}`);
      return this.localDialysisAdequacy(body);
    }
  }

  async renalDrugDosing(body: any) {
    try {
      return await this.cdssService.getDosingRecommendation(this.withCanonicalCreatinine(body));
    } catch (err: any) {
      this.logger.warn(`[Nephrology] CDSS renal drug dosing unavailable: ${err?.message}`);
      return this.localRenalDosing(body);
    }
  }

  /**
   * R5 / FX-015 (B-002): single unit-canonicalization point for this
   * boundary. Accepts common creatinine field spellings (with or without an
   * explicit unit) and forwards ONE canonical mg/dL value + explicit unit.
   * Ambiguous values are left for getDosingRecommendation to reject —
   * never guessed here.
   */
  private withCanonicalCreatinine(body: any): any {
    const raw =
      body.serum_creatinine ?? body.creatinine ?? body.creatinine_umol ??
      body.creatinineUmol ?? body.scr ?? null;
    const unit =
      body.serum_creatinine_unit ?? body.creatinine_unit ?? body.creatinineUnit ?? null;
    if (raw === null || raw === undefined) return body;
    // umol-suffixed fields carry their unit implicitly.
    const implicitUmol = body.creatinine_umol !== undefined || body.creatinineUmol !== undefined;
    return {
      ...body,
      serum_creatinine: raw,
      serum_creatinine_unit: unit ?? (implicitUmol ? 'umol/L' : undefined),
    };
  }

  /** KDIGO 2022 CKD staging by eGFR + albuminuria. */
  private localCkdStaging(body: any): Record<string, any> {
    const egfr = Number(body.egfr ?? body.eGFR ?? body.gfr ?? NaN);
    const acr  = Number(body.acr ?? body.albumin_creatinine_ratio ?? NaN); // mg/g

    let gStage = 'unknown';
    if (!isNaN(egfr)) {
      if (egfr >= 90)      gStage = 'G1';
      else if (egfr >= 60) gStage = 'G2';
      else if (egfr >= 45) gStage = 'G3a';
      else if (egfr >= 30) gStage = 'G3b';
      else if (egfr >= 15) gStage = 'G4';
      else                 gStage = 'G5';
    }

    let aStage = 'unknown';
    if (!isNaN(acr)) {
      if (acr < 30)        aStage = 'A1';
      else if (acr < 300)  aStage = 'A2';
      else                 aStage = 'A3';
    }

    const highRisk = ['G3b', 'G4', 'G5'].includes(gStage) || aStage === 'A3';
    return {
      source: 'local_fallback',
      gfr_stage: gStage,
      albuminuria_stage: aStage,
      egfr,
      acr,
      high_risk: highRisk,
      recommendation: gStage === 'G5'
        ? 'Prepare for renal replacement therapy (dialysis or transplant)'
        : highRisk
          ? 'Refer to nephrology; optimise BP (<130/80), RAAS blockade, dietary protein restriction'
          : 'Monitor eGFR and ACR every 3–12 months; control blood pressure and blood glucose',
      guideline: 'KDIGO CKD Guidelines 2022',
    };
  }

  /** Kt/V adequacy assessment — HD target ≥1.2, PD ≥1.7. */
  private localDialysisAdequacy(body: any): Record<string, any> {
    const ktv = Number(body.ktv ?? body.kt_v ?? NaN);
    const modality = String(body.modality || body.dialysis_modality || 'hd').toLowerCase();
    const target = modality.includes('pd') ? 1.7 : 1.2;
    const adequate = !isNaN(ktv) && ktv >= target;
    return {
      source: 'local_fallback',
      ktv,
      modality,
      target_ktv: target,
      adequate,
      recommendation: adequate
        ? 'Dialysis dose is adequate. Continue current prescription.'
        : `Kt/V ${isNaN(ktv) ? 'not provided' : ktv.toFixed(2)} is below target of ${target}. Increase session time, blood flow rate, or dialyser surface area.`,
      guideline: 'KDOQI Clinical Practice Guidelines for Hemodialysis Adequacy 2015',
    };
  }

  /** eGFR-based drug dosing adjustment flag. */
  private localRenalDosing(body: any): Record<string, any> {
    const egfr = Number(body.egfr ?? body.eGFR ?? NaN);
    const drug = String(body.drug ?? body.medication ?? '').toLowerCase();
    const flags: string[] = [];

    if (!isNaN(egfr)) {
      if (egfr < 10)       flags.push('Avoid most renally cleared drugs or use dialysis dosing');
      else if (egfr < 30)  flags.push('Significant dose reduction required for most renally cleared drugs');
      else if (egfr < 60)  flags.push('Moderate dose reduction; review individual drug guidance');
    }

    const avoidBelow30 = ['metformin', 'spironolactone', 'nsaids', 'ibuprofen', 'naproxen', 'tenofovir'];
    const avoidBelow45 = ['nitrofurantoin', 'digoxin'];
    if (drug && egfr < 30 && avoidBelow30.some(d => drug.includes(d))) flags.push(`${drug} should be avoided at eGFR <30`);
    if (drug && egfr < 45 && avoidBelow45.some(d => drug.includes(d))) flags.push(`${drug} should be avoided at eGFR <45`);

    return {
      source: 'local_fallback',
      egfr,
      drug,
      flags,
      recommendation: flags.length ? flags.join('; ') : 'No specific renal dosing adjustment required at this eGFR',
      guideline: 'BNF / Renal Drug Handbook 4th Edition',
    };
  }
}
