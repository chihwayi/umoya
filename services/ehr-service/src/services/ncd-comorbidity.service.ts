import { Injectable, Logger } from '@nestjs/common';
import { TenantService } from './tenant.service';
import { CdssService } from './cdss.service';
import { NcdComorbidityProfile } from '../entities/ncd-comorbidity-profile.entity';

// R5 / FX-027 (B-014): the inline hand-table (with its dead cap) is deleted.
// The single Framingham implementation lives in ./cvd-risk (Framingham ATP
// III points table, mmol/L inputs); this boundary converts and delegates.
import { framinghamRisk as framinghamPointsRisk } from './cvd-risk';
@Injectable()
export class NcdComorbidityService {
  private readonly logger = new Logger(NcdComorbidityService.name);

  constructor(
    private readonly tenantService: TenantService,
    private readonly cdssService: CdssService,
  ) {}

  async getOrCreateProfile(tenantId: string, patientId: string): Promise<NcdComorbidityProfile> {
    const db = await this.tenantService.getTenantDatabase(tenantId);
    const repo = db.getRepository(NcdComorbidityProfile);
    const existing = await repo.findOne({ where: { patientId } });
    if (existing) return existing;
    return repo.save(repo.create({ patientId }));
  }

  async updateProfile(tenantId: string, patientId: string, data: Partial<NcdComorbidityProfile>): Promise<NcdComorbidityProfile> {
    const db = await this.tenantService.getTenantDatabase(tenantId);
    const repo = db.getRepository(NcdComorbidityProfile);
    const existing = await repo.findOne({ where: { patientId } });
    if (existing) {
      await repo.update(existing.id, data as any);
      return repo.findOne({ where: { patientId } }) as Promise<NcdComorbidityProfile>;
    }
    return repo.save(repo.create({ ...data, patientId }));
  }

  // Aggregates data from all specialty modules for a patient into a unified NCD profile
  async syncProfile(tenantId: string, patientId: string): Promise<NcdComorbidityProfile & { riskAssessment: any }> {
    const db = await this.tenantService.getTenantDatabase(tenantId);

    // Pull latest data from each specialty module
    const [dmRecord] = await db.query(
      `SELECT hba1c_value, hba1c_date, diabetes_type FROM diabetes_registry WHERE patient_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [patientId],
    ).catch(() => [null]);

    const [bpRecord] = await db.query(
      `SELECT systolic, diastolic, recorded_at FROM vitals WHERE patient_id = $1 AND systolic IS NOT NULL ORDER BY recorded_at DESC LIMIT 1`,
      [patientId],
    ).catch(() => [null]);

    const [ckdRecord] = await db.query(
      `SELECT stage, egfr_value, assessment_date FROM ckd_assessment WHERE patient_id = $1 ORDER BY assessment_date DESC LIMIT 1`,
      [patientId],
    ).catch(() => [null]);

    const [retinoRecord] = await db.query(
      `SELECT grade, screening_date, next_screening_date FROM retinopathy_screening WHERE patient_id = $1 ORDER BY screening_date DESC LIMIT 1`,
      [patientId],
    ).catch(() => [null]);

    const [lipidRecord] = await db.query(
      `SELECT ldl_value, ldl_date FROM diabetes_care_bundle WHERE patient_id = $1 AND ldl_value IS NOT NULL ORDER BY bundle_date DESC LIMIT 1`,
      [patientId],
    ).catch(() => [null]);

    // Build update from cross-module data
    const update: Partial<NcdComorbidityProfile> = {};
    if (dmRecord) {
      update.hasDiabetes = true;
      update.diabetesType = dmRecord.diabetes_type ?? null;
      update.hba1cLatest = dmRecord.hba1c_value ?? null;
      update.hba1cDate = dmRecord.hba1c_date ?? null;
    }
    if (bpRecord) {
      update.hasHypertension = true;
      update.bpSystolicLatest = bpRecord.systolic;
      update.bpDiastolicLatest = bpRecord.diastolic;
      update.bpDate = bpRecord.recorded_at?.toISOString?.()?.slice(0, 10) ?? null;
    }
    if (ckdRecord) {
      update.hasCkd = true;
      update.ckdStage = ckdRecord.stage ?? null;
      update.egfrLatest = ckdRecord.egfr_value ?? null;
      update.egfrDate = ckdRecord.assessment_date ?? null;
    }
    if (retinoRecord) {
      update.hasRetinopathy = retinoRecord.grade && retinoRecord.grade !== 'none';
      update.retinopathyGrade = retinoRecord.grade ?? null;
      update.lastEyeReviewDate = retinoRecord.screening_date ?? null;
      update.nextEyeReviewDate = retinoRecord.next_screening_date ?? null;
    }
    if (lipidRecord) {
      update.hasDyslipidaemia = true;
      update.ldlLatestMmolL = lipidRecord.ldl_value ?? null;
      update.ldlDate = lipidRecord.ldl_date ?? null;
    }

    // Generate alerts
    const alerts: string[] = [];
    if (update.hba1cLatest && update.hba1cLatest > 8) alerts.push(`HbA1c ${update.hba1cLatest}% above target — intensify DM management`);
    if (update.bpSystolicLatest && update.bpSystolicLatest > 140) alerts.push(`BP ${update.bpSystolicLatest}/${update.bpDiastolicLatest} mmHg — uncontrolled hypertension`);
    if (update.egfrLatest && update.egfrLatest < 30) alerts.push(`eGFR ${update.egfrLatest} mL/min — CKD stage G4/G5 — nephrology review`);
    if (update.hasDiabetes && !update.lastEyeReviewDate) alerts.push('Annual retinopathy screening overdue');
    if (update.ldlLatestMmolL && update.ldlLatestMmolL > 3.0 && !update.onStatin) alerts.push('LDL elevated — statin therapy recommended');

    update.alerts = alerts;
    const profile = await this.updateProfile(tenantId, patientId, update);

    // CDSS cardiovascular risk assessment
    const cdss = await this.cdssService.riskAssessment({
      patientId,
      diagnoses: [
        ...(update.hasDiabetes ? ['diabetes mellitus'] : []),
        ...(update.hasHypertension ? ['hypertension'] : []),
        ...(update.hasCkd ? [`CKD ${update.ckdStage ?? ''}`] : []),
        ...(update.hasCvd ? ['cardiovascular disease'] : []),
      ],
      vitals: bpRecord ? { systolic: bpRecord.systolic, diastolic: bpRecord.diastolic } : {},
      context: 'ncd_comorbidity_review',
      specialty: 'internal_medicine',
      module: 'ncd_comorbidity',
    }, null as any, undefined).catch((e: any) => {
      this.logger.warn(`CDSS NCD comorbidity cardiovascular risk assessment failed: ${e?.message}`);
      return null;
    });

    return { ...profile, riskAssessment: { alerts, cdss: cdss ?? { cdssUnavailable: true } } };
  }

  async cvdRisk(tenantId: string, payload: Record<string, any>): Promise<any> {
    // R5 / FX-027: no silent defaults (the old age-50/SBP-120/chol-5
    // fallbacks made "low" the answer for missing data). Missing inputs
    // return insufficient-data; diabetes is recorded as outside the ATP III
    // points model, not folded in silently.
    let estimate;
    try {
      estimate = framinghamPointsRisk({
        age: payload.age ?? null,
        gender: payload.gender ?? null,
        smoker: payload.smoking ?? null,
        sbp: payload.sbp ?? null,
        treated: payload.onBpMeds ?? null,
        totalCholesterolMmolL: payload.totalCholMmolL ?? null,
        hdlMmolL: payload.hdlMmolL ?? null,
      });
    } catch (err: any) {
      return {
        status: 'insufficient-data',
        requiredData: ['age', 'gender', 'smoker', 'sbp', 'treated', 'totalCholesterolMmolL', 'hdlMmolL'],
        detail: err?.message ?? String(err),
      };
    }
    const recommendation = estimate.riskCategory === 'high'
      ? 'High estimated CVD risk — discuss statin therapy, BP control, smoking cessation, diet, exercise with a clinician (estimate only, not a validated prediction)'
      : estimate.riskCategory === 'moderate'
      ? 'Moderate estimated CVD risk — lifestyle modification; discuss statin if indicated (estimate only)'
      : 'Low estimated CVD risk — lifestyle advice; reassess in 5 years (estimate only)';

    const cdss = await this.cdssService.riskAssessment({
      patientId: payload.patientId,
      diagnoses: payload.diagnoses ?? [],
      vitals: { systolic: payload.sbp },
      context: 'cardiovascular_risk',
      specialty: 'internal_medicine',
      module: 'cvd_risk_stratification',
    }, null as any, undefined).catch((e: any) => {
      this.logger.warn(`CDSS cardiovascular risk assessment failed: ${e?.message}`);
      return null;
    });

    return {
      framinghamRisk10yr: estimate.riskPercent,
      points: estimate.points,
      label: estimate.label,
      riskCategory: estimate.riskCategory,
      disclaimer: estimate.disclaimer,
      diabetesNote: payload.diabetes === true
        ? 'Diabetes is a major CVD risk factor outside the ATP III points model — manage per diabetes guidance regardless of this estimate.'
        : undefined,
      recommendation,
      cdss: cdss ?? { cdssUnavailable: true },
    };
  }
}
