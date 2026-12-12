import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantService } from './tenant.service';
import { FhirIngestionLog } from '../entities/fhir-ingestion-log.entity';
import type * as fhir from 'fhir/r4';

// R7 / I-004: idempotent FHIR inbound with honest per-resource status.
//
// Audit (sprintC_inbound) proved four defects in the old implementation:
//  1. `ON CONFLICT DO NOTHING` with NO unique constraint never fires, so
//     `conflict` was always false and resubmission stored duplicates;
//  2. skipped/failed/dropped resources were still counted as `imported`;
//  3. new MedicationRequests were DROPPED yet counted;
//  4. every Condition was hardcoded `code_system='ICD10'`, even SNOMED ones.
//
// The fix:
//  - a real idempotency ledger (`fhir_inbound_keys`, UNIQUE on
//    (source_system, resource_type, source_key), provisioned via the
//    r7 bundle) — the ON CONFLICT clause now fires against a genuine
//    constraint, so resubmissions return `skipped/duplicate-resubmission`
//    and store nothing twice;
//  - per-resource results with status created|updated|skipped|failed|
//    conflict — `resources_imported` counts ONLY created+updated, never
//    a blanket "imported" regardless of outcome;
//  - real conflict detection (same natural key, different value ->
//    `conflict`, existing row kept for review, never silently
//    overwritten — the old "newer timestamp wins" comment was false;
//    no such overwrite exists);
//  - code-system passthrough (SNOMED stays SNOMED_CT);
//  - MedicationRequests are actually persisted (previously dropped);
//    a missing requester (doctor_id is NOT NULL) fails closed with a
//    reason instead of a silent drop;
//  - no swallowed insert errors: every failure is `failed` with reason.
// Fail closed throughout: unknown subjects, missing subjects, and
// unsupported types are `skipped` with reasons, never imported.

export type InboundResourceStatus =
  | 'created'
  | 'updated'
  | 'skipped'
  | 'failed'
  | 'conflict';

export interface InboundResourceResult {
  resourceType: string;
  sourceId?: string;
  status: InboundResourceStatus;
  reason?: string;
}

export interface IngestBundleResult {
  logId: string;
  received: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  conflicts: number;
  results: InboundResourceResult[];
}

@Injectable()
export class FhirInboundService {
  private readonly logger = new Logger(FhirInboundService.name);

  constructor(private readonly tenantService: TenantService) {}

  async ingestBundle(
    subdomain: string,
    bundle: fhir.Bundle,
    sourceSystem: string,
  ): Promise<IngestBundleResult> {
    const ds = await this.tenantService.getTenantDatabase(subdomain);
    const log = ds.getRepository(FhirIngestionLog).create({
      sourceSystem,
      bundleId: bundle.id,
      receivedAt: new Date(),
      resourcesReceived: bundle.entry?.length || 0,
      status: 'pending',
    });
    const savedLog = await ds.getRepository(FhirIngestionLog).save(log);

    const results: InboundResourceResult[] = [];
    for (const entry of bundle.entry || []) {
      const resource = entry.resource;
      if (!resource) {
        results.push({ resourceType: 'unknown', status: 'skipped', reason: 'empty-entry' });
        continue;
      }
      try {
        results.push(await this.importResource(ds, resource, sourceSystem));
      } catch (e: any) {
        results.push({
          resourceType: resource.resourceType,
          sourceId: (resource as any).id,
          status: 'failed',
          reason: e?.message || 'import-error',
        });
      }
    }

    const created = results.filter((r) => r.status === 'created').length;
    const updated = results.filter((r) => r.status === 'updated').length;
    const skipped = results.filter((r) => r.status === 'skipped').length;
    const failed = results.filter((r) => r.status === 'failed').length;
    const conflicts = results.filter((r) => r.status === 'conflict').length;
    const failures = results.filter((r) => r.status === 'failed' || r.status === 'conflict');

    await ds.getRepository(FhirIngestionLog).update(savedLog.id, {
      resourcesImported: created + updated,
      conflictsDetected: conflicts,
      conflictsResolved: 0,
      status: failed > 0 && created + updated === 0 ? 'failed' : failed > 0 || skipped > 0 || conflicts > 0 ? 'partial' : 'completed',
      errorDetails: failures.length ? failures : null,
    });

    return {
      logId: savedLog.id,
      received: results.length,
      created,
      updated,
      skipped,
      failed,
      conflicts,
      results,
    };
  }

  async getIngestionLogs(ds: DataSource) {
    return ds.getRepository(FhirIngestionLog).find({ order: { receivedAt: 'DESC' } });
  }

  /**
   * Idempotency ledger claim. Returns true when this caller owns the key
   * (first ingestion); false on resubmission. Backed by the real UNIQUE
   * (source_system, resource_type, source_key) constraint provisioned in
   * the r7 bundle — the clause genuinely fires, unlike the old
   * constraint-less ON CONFLICT.
   */
  private async claimKey(
    ds: any,
    sourceSystem: string,
    resourceType: string,
    sourceKey: string,
  ): Promise<boolean> {
    const rows = await ds.query(
      `INSERT INTO fhir_inbound_keys (source_system, resource_type, source_key)
       VALUES ($1, $2, $3)
       ON CONFLICT (source_system, resource_type, source_key) DO NOTHING
       RETURNING id`,
      [sourceSystem, resourceType, sourceKey],
    );
    return Array.isArray(rows) && rows.length > 0;
  }

  private async importResource(
    ds: any,
    resource: fhir.Resource,
    sourceSystem: string,
  ): Promise<InboundResourceResult> {
    switch (resource.resourceType) {
      case 'Observation':
        return this.importObservation(ds, resource as fhir.Observation, sourceSystem);
      case 'Condition':
        return this.importCondition(ds, resource as fhir.Condition, sourceSystem);
      case 'MedicationRequest':
        return this.importMedicationRequest(ds, resource as fhir.MedicationRequest, sourceSystem);
      default:
        this.logger.debug(`Skipping unsupported resource type: ${resource.resourceType}`);
        return {
          resourceType: resource.resourceType,
          sourceId: (resource as any).id,
          status: 'skipped',
          reason: `unsupported-type:${resource.resourceType}`,
        };
    }
  }

  private subjectPatientId(resource: any): string | undefined {
    return resource?.subject?.reference?.replace('Patient/', '') || undefined;
  }

  /** Stable dedup key: the source's resource id when present, otherwise a
   * deterministic content hash so identical content still dedups. */
  private sourceKey(resource: any, fallbackParts: Array<string | number | undefined | null>): string {
    if (resource?.id) return `id:${resource.id}`;
    const crypto = require('crypto');
    return `hash:${crypto.createHash('sha256').update(JSON.stringify(fallbackParts)).digest('hex')}`;
  }

  /**
   * R7 / I-004: LOINC -> real `vitals` column. The old code inserted into
   * generic (measurement_type, value, unit, source) columns that DO NOT
   * EXIST on the wide vitals table — every insert failed and the
   * .catch-swallow counted it as imported. Unmapped codes are a loud
   * `skipped/unmapped-observation-code` coverage gap, never a fake row.
   */
  private static readonly OBS_CODE_TO_COLUMN: Record<string, string> = {
    '8480-6': 'systolic_bp',
    '8462-4': 'diastolic_bp',
    '8867-4': 'heart_rate',
    '8310-5': 'temperature',
    '59408-5': 'oxygen_saturation',
    '2708-6': 'oxygen_saturation',
    '9279-1': 'respiratory_rate',
    '29463-7': 'weight',
    '8302-2': 'height',
    '2339-0': 'blood_glucose',
  };

  private async importObservation(
    ds: any,
    obs: fhir.Observation,
    sourceSystem: string,
  ): Promise<InboundResourceResult> {
    const patientId = this.subjectPatientId(obs);
    if (!patientId) return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'skipped', reason: 'missing-subject' };
    // Panels (e.g. our own 85354-9 BP export): import each component.
    const components = (obs as any).component;
    if (!(obs as any).valueQuantity?.value && Array.isArray(components) && components.length) {
      const parts: InboundResourceResult[] = [];
      for (const comp of components) {
        parts.push(await this.importObservation(
          ds,
          { ...obs, code: comp.code, valueQuantity: comp.valueQuantity, component: undefined } as any,
          sourceSystem,
        ));
      }
      const statuses = parts.map((p) => p.status);
      const status: InboundResourceStatus =
        statuses.includes('created') ? 'created'
        : statuses.includes('conflict') ? 'conflict'
        : statuses.includes('failed') ? 'failed'
        : statuses.includes('updated') ? 'updated' : 'skipped';
      return {
        resourceType: 'Observation', sourceId: (obs as any).id, status,
        reason: `panel components: ${parts.map((p) => p.status).join(',')}`,
      };
    }
    const code = obs.code?.coding?.[0]?.code;
    if (!code) return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'skipped', reason: 'missing-code' };
    const column = FhirInboundService.OBS_CODE_TO_COLUMN[code];
    if (!column) {
      return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'skipped', reason: `unmapped-observation-code:${code}` };
    }
    const value = (obs as any).valueQuantity?.value;
    if (value === undefined || value === null || Number.isNaN(Number(value))) {
      return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'skipped', reason: 'missing-value' };
    }
    const effective = obs.effectiveDateTime ? new Date(obs.effectiveDateTime) : new Date();
    if (Number.isNaN(effective.getTime())) {
      return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'failed', reason: 'invalid-effectiveDateTime' };
    }
    // recorded_by is NOT NULL on vitals: provenance is required, so a
    // performer-less observation fails closed instead of attributing
    // clinical data to nobody.
    const recorder = (obs as any).performer?.[0]?.reference?.replace('Practitioner/', '');
    if (!recorder) {
      return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'failed', reason: 'missing-recorder' };
    }

    const key = this.sourceKey(obs, [patientId, code, effective.toISOString().slice(0, 10), value]);
    if (!(await this.claimKey(ds, sourceSystem, 'Observation', key))) {
      return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'skipped', reason: 'duplicate-resubmission' };
    }

    // Real conflict detection: same patient + calendar day with a
    // DIFFERENT value in the mapped column is flagged for review, never
    // silently overwritten (the old "newer timestamp wins" comment was
    // false — no such overwrite existed).
    const existing = await ds.query(
      `SELECT id, ${column} AS value FROM vitals
       WHERE patient_id = $1 AND recorded_at::date = $2::date AND ${column} IS NOT NULL
       ORDER BY recorded_at DESC LIMIT 1`,
      [patientId, effective.toISOString()],
    );
    if (existing?.length && String(existing[0].value) !== String(value)) {
      return {
        resourceType: 'Observation',
        sourceId: (obs as any).id,
        status: 'conflict',
        reason: `existing ${code}=${existing[0].value} differs from inbound ${value}; kept existing for review`,
      };
    }
    if (existing?.length) {
      return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'skipped', reason: 'duplicate-resubmission' };
    }

    await ds.query(
      `INSERT INTO vitals (patient_id, ${column}, recorded_at, vital_source, recorded_by)
       VALUES ($1, $2, $3, 'fhir_inbound', $4)`,
      [patientId, Number(value), effective, recorder],
    );
    return { resourceType: 'Observation', sourceId: (obs as any).id, status: 'created' };
  }

  private async importCondition(
    ds: any,
    cond: fhir.Condition,
    sourceSystem: string,
  ): Promise<InboundResourceResult> {
    const patientId = this.subjectPatientId(cond);
    if (!patientId) return { resourceType: 'Condition', sourceId: (cond as any).id, status: 'skipped', reason: 'missing-subject' };
    const code = cond.code?.coding?.[0]?.code || '';
    if (!code) return { resourceType: 'Condition', sourceId: (cond as any).id, status: 'skipped', reason: 'missing-code' };
    const desc = cond.code?.text || cond.code?.coding?.[0]?.display || '';
    // R7 / I-004: pass the REAL system through — the old hardcoded
    // 'ICD10' mislabeled every SNOMED condition.
    const systemUri = cond.code?.coding?.[0]?.system || '';
    const codeSystem = this.systemUriToCodeSystem(systemUri);

    const key = this.sourceKey(cond, [patientId, code, codeSystem]);
    if (!(await this.claimKey(ds, sourceSystem, 'Condition', key))) {
      return { resourceType: 'Condition', sourceId: (cond as any).id, status: 'skipped', reason: 'duplicate-resubmission' };
    }

    const existing = await ds.query(
      `SELECT id, status FROM problems WHERE patient_id = $1 AND code = $2 AND code_system = $3 LIMIT 1`,
      [patientId, code, codeSystem],
    );
    if (existing?.length) {
      const inboundStatus = cond.clinicalStatus?.coding?.[0]?.code === 'resolved' ? 'resolved' : 'active';
      if (existing[0].status !== inboundStatus) {
        await ds.query(`UPDATE problems SET status = $1 WHERE id = $2`, [inboundStatus, existing[0].id]);
        return { resourceType: 'Condition', sourceId: (cond as any).id, status: 'updated', reason: `status ${existing[0].status}->${inboundStatus}` };
      }
      return { resourceType: 'Condition', sourceId: (cond as any).id, status: 'skipped', reason: 'duplicate-resubmission' };
    }

    await ds.query(
      `INSERT INTO problems (patient_id, description, code, code_system, status, source)
       VALUES ($1, $2, $3, $4, 'active', 'fhir_inbound')`,
      [patientId, desc, code, codeSystem],
    );
    return { resourceType: 'Condition', sourceId: (cond as any).id, status: 'created' };
  }

  private async importMedicationRequest(
    ds: any,
    med: fhir.MedicationRequest,
    sourceSystem: string,
  ): Promise<InboundResourceResult> {
    const patientId = this.subjectPatientId(med);
    if (!patientId) return { resourceType: 'MedicationRequest', sourceId: (med as any).id, status: 'skipped', reason: 'missing-subject' };
    const drug = (med as any).medicationCodeableConcept?.text
      || (med as any).medicationCodeableConcept?.coding?.[0]?.display
      || '';
    if (!drug) return { resourceType: 'MedicationRequest', sourceId: (med as any).id, status: 'skipped', reason: 'missing-medication' };
    // doctor_id is NOT NULL on prescriptions: without a requester we
    // cannot persist — fail closed with a reason, never drop+count.
    const requesterRef = (med as any).requester?.reference?.replace('Practitioner/', '');
    if (!requesterRef) {
      return { resourceType: 'MedicationRequest', sourceId: (med as any).id, status: 'failed', reason: 'missing-requester' };
    }
    const dosageText = (med as any).dosageInstruction?.[0]?.text
      || String((med as any).dosageInstruction?.[0]?.doseAndRate?.[0]?.doseQuantity?.value ?? '');

    const key = this.sourceKey(med, [patientId, drug, dosageText]);
    if (!(await this.claimKey(ds, sourceSystem, 'MedicationRequest', key))) {
      return { resourceType: 'MedicationRequest', sourceId: (med as any).id, status: 'skipped', reason: 'duplicate-resubmission' };
    }

    const existing = await ds.query(
      `SELECT id FROM prescriptions WHERE patient_id = $1 AND medication_name ILIKE $2 AND status = 'active'`,
      [patientId, `%${drug}%`],
    );
    if (existing?.length > 0) {
      return { resourceType: 'MedicationRequest', sourceId: (med as any).id, status: 'conflict', reason: 'active duplicate prescription exists; pharmacist review needed' };
    }

    const status = (med as any).status === 'cancelled' || (med as any).status === 'entered-in-error' ? 'cancelled'
      : (med as any).status === 'completed' || (med as any).status === 'stopped' ? 'completed' : 'active';
    // NOTE: `indication` is a virtual field on Prescription (no column) —
    // the reasonCode text is preserved as an "Indication:" prefix on the
    // real `instructions` column rather than dropped.
    const patientInstructions = (med as any).dosageInstruction?.[0]?.additionalInstruction?.[0]?.text ?? null;
    const reasonText = (med as any).reasonCode?.[0]?.text ?? null;
    const instructions = patientInstructions
      ?? (reasonText ? `Indication: ${reasonText}` : null);
    await ds.query(
      `INSERT INTO prescriptions (patient_id, doctor_id, medication_name, dosage, frequency, quantity, instructions, status, prescribed_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
      [
        patientId,
        requesterRef,
        drug,
        dosageText || 'unspecified',
        'unspecified',
        (med as any).dispenseRequest?.quantity?.value ?? 1,
        instructions,
        status,
      ],
    );
    return { resourceType: 'MedicationRequest', sourceId: (med as any).id, status: 'created' };
  }

  /** R7 / I-004: system-URI passthrough shared with the Condition mapper's
   * reverse map — unknown URIs stay UNKNOWN, never a wrong system. */
  private systemUriToCodeSystem(system: string): string {
    if (system.includes('snomed')) return 'SNOMED_CT';
    if (system.includes('icd-10-cm')) return 'ICD10CM';
    if (system.includes('icd-10')) return 'ICD10';
    if (system.includes('icd-9')) return 'ICD9';
    if (system.includes('loinc')) return 'LOINC';
    if (system.includes('rxnorm')) return 'RXNORM';
    return system ? 'UNKNOWN' : 'UNKNOWN';
  }
}
