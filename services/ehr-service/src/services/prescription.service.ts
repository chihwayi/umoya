import { Injectable, NotFoundException, Logger, Optional, BadRequestException, Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Prescription, PrescriptionStatus } from '../entities/prescription.entity';
import { TerminologyService } from './terminology.service';
import { CdssHookService } from './cdss-hook.service';
import { ClinicalWorkflowService } from './clinical-workflow.service';
import { CdssService } from './cdss.service';
import { HipaaAuditService } from './hipaa-audit.service';
import { StoreroomService } from './storeroom.service';
import { PgxService } from './pgx.service';

interface StoredConceptSummary {
  conceptId: string;
  term: string;
  moduleId?: string;
  definitionStatus?: string;
}

@Injectable()
export class PrescriptionService {
  private readonly logger = new Logger(PrescriptionService.name);

  constructor(
    private readonly terminologyService: TerminologyService,
    private readonly cdssHookService: CdssHookService,
    @Optional() private workflowService?: ClinicalWorkflowService,
    @Optional() @Inject(CdssService) private readonly cdssService?: CdssService,
    @Optional() @Inject(HipaaAuditService) private readonly hipaaAuditService?: HipaaAuditService,
    @Optional() private readonly storeroomService?: StoreroomService,
    @Optional() private readonly pgxService?: PgxService,
  ) {}
  
  private extractConceptId(candidate: any): string | null {
    if (!candidate) {
      return null;
    }
    if (typeof candidate === 'string') {
      return candidate.trim();
    }
    return (
      candidate?.conceptId ??
      candidate?.snomedConceptId ??
      candidate?.snomed_code ??
      candidate?.snomedCode ??
      candidate?.code ??
      null
    );
  }

  private async resolveConcept(
    tenantDb: DataSource,
    raw: any,
  ): Promise<StoredConceptSummary | null> {
    if (raw === undefined || raw === null) {
      return null;
    }

    const conceptIdCandidate = this.extractConceptId(raw);
    if (!conceptIdCandidate) {
      return null;
    }

    const conceptId = String(conceptIdCandidate).trim();
    let validated:
      | {
          conceptId: string;
          preferredTerm?: string;
          term?: string;
          moduleId?: string;
          definitionStatus?: string;
        }
      | null = null;

    if (/^\d+$/.test(conceptId)) {
      try {
        validated = await this.terminologyService.validateConcept(tenantDb, conceptId);
      } catch (error: any) {
        this.logger.warn(
          `SNOMED validation failed for concept "${conceptId}": ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    } else {
      this.logger.warn(`Received non-numeric SNOMED concept "${conceptId}" for prescription payload.`);
      return null;
    }

    const rawTerm =
      (typeof raw === 'object' && (raw.preferredTerm || raw.term || raw.fullySpecifiedName)) ||
      null;
    const term = rawTerm ?? validated?.preferredTerm ?? validated?.term ?? null;

    if (!term && !validated) {
      return null;
    }

    return {
      conceptId: validated?.conceptId ?? conceptId,
      term: term ?? '',
      moduleId: validated?.moduleId ?? raw?.moduleId,
      definitionStatus: validated?.definitionStatus ?? raw?.definitionStatus,
    };
  }

  async create(
    createDto: any,
    tenantDb: DataSource,
    prescriberId: string,
    tenantId?: string,
    opts?: { role?: string; overrideReason?: string; confirmedAllergyUnknown?: boolean; confirmedInteractionsNotChecked?: boolean },
  ): Promise<Prescription & { cdssInsights?: any; medicationSafetyReview?: { reviewRequired: boolean; uncodedMedications: string[] } }> {
    // R4 / FX-013 + FX-014 — THE prescribing-safety gate (single mechanism).
    // Replaces the Sprint-112 advisory CDSS block (which could only ever
    // match one seeded pair and never checked allergies). Unconditional:
    // accessor and input are REQUIRED, omission throws (R2 lesson 1).
    // Unknown allergy status blocks without explicit confirmation (E2E-007).
    let medicationSafetyReview: { reviewRequired: boolean; uncodedMedications: string[] } | undefined;
    if (createDto.patientId) {
      const { loadPrescribingSafetyContext } = await import('./prescribing-safety-context');
      const { enforcePrescribingSafety } = await import('./prescribing-safety');
      const ctx = await loadPrescribingSafetyContext(tenantDb, createDto.patientId);
      try {
        const verdict = enforcePrescribingSafety(
          {
            path: 'direct',
            patientId: createDto.patientId,
            newMedication: createDto.medicationName,
            currentMedications: ctx.currentMedications,
            allergies: ctx.allergies,
          },
          { userId: prescriberId, role: opts?.role ?? '' },
          opts?.overrideReason || opts?.confirmedAllergyUnknown || opts?.confirmedInteractionsNotChecked
            ? {
                reason: opts?.overrideReason ?? '',
                confirmedAllergyUnknown: opts?.confirmedAllergyUnknown,
                confirmedInteractionsNotChecked: opts?.confirmedInteractionsNotChecked,
                audit: (entry) => {
                  this.logger.log(`Prescribing-safety override: ${JSON.stringify(entry)}`);
                  if (this.hipaaAuditService) {
                    this.hipaaAuditService
                      .logPhiAccess(
                        tenantDb,
                        prescriberId,
                        '',
                        '',
                        'prescription_contraindication_blocked' as any,
                        'prescription',
                        null,
                        createDto.patientId,
                        undefined,
                        undefined,
                        undefined,
                        { fields: ['drug_name', 'contraindication'] },
                      )
                      .catch((e: any) => this.logger.warn(`Override audit log failed: ${e?.message}`));
                  }
                },
              }
            : undefined,
        );
        // A medication that could not be resolved to an ingredient identity
        // was NOT actually checked — surface explicitly, never "verified
        // clear".
        if (verdict.interaction.reviewRequired) {
          medicationSafetyReview = {
            reviewRequired: true,
            uncodedMedications: verdict.interaction.uncodedMedications,
          };
        }
      } catch (e: any) {
        if (/PRESCRIBING_SAFETY|CONTRAINDICATED_INTERACTION|ALLERGY|NOT_CHECKED/.test(e?.message ?? '')) {
          if (this.hipaaAuditService) {
            await this.hipaaAuditService
              .logPhiAccess(
                tenantDb,
                prescriberId,
                '',
                '',
                'prescription_contraindication_blocked' as any,
                'prescription',
                null,
                createDto.patientId,
                undefined,
                undefined,
                undefined,
                { fields: ['drug_name', 'contraindication'] },
              )
              .catch(() => undefined);
          }
          throw new BadRequestException({
            code: 'CONTRAINDICATION_HARD_STOP',
            message: e.message,
            requiresOverride: true,
            overrideEndpoint: '/pharmacy/prescriptions/override-contraindication',
          });
        }
        throw e;
      }
    }

    // Resolve SNOMED concept for medication_name
    const medicationConcept = await this.resolveConcept(tenantDb, createDto.medication_name_snomed || createDto.medicationNameSnomed);

    // Fix (2026-09-04): this INSERT referenced 8 columns that have never existed
    // in the real schema (prescription_number, prescriber_id, generic_name,
    // strength, form, route, start_date, end_date, indication, pharmacy_notes —
    // the entity itself documents most of these as "virtual fields that don't
    // exist in database"), and omitted `duration`, which IS a real NOT NULL
    // column — so prescription creation has never actually succeeded against
    // the provisioned schema. Rewritten against the real `prescriptions` table.
    const result = await tenantDb.query(
      `
      INSERT INTO prescriptions (
        patient_id, doctor_id, medical_record_id,
        medication_name, medication_name_snomed_code, medication_name_snomed_term,
        medication_name_snomed_module_id, medication_name_snomed_definition_status,
        dosage, frequency, duration, quantity, refills, instructions,
        is_controlled, controlled_schedule, status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *
      `,
      [
        createDto.patientId,
        prescriberId,
        createDto.medicalRecordId ?? null,
        createDto.medicationName,
        medicationConcept?.conceptId ?? null,
        medicationConcept?.term ?? null,
        medicationConcept?.moduleId ?? null,
        medicationConcept?.definitionStatus ?? null,
        createDto.dosage,
        createDto.frequency,
        createDto.duration ?? null,
        createDto.quantity,
        createDto.refills ?? 0,
        createDto.instructions ?? null,
        createDto.isControlled ?? false,
        createDto.controlledSchedule ?? null,
        createDto.status ?? PrescriptionStatus.ACTIVE,
      ],
    );

    // Raw tenantDb.query() returns snake_case column names, not TypeORM's
    // camelCase entity properties — map explicitly so downstream code
    // (createdPrescription.patientId, .medicationName, .status below) and the
    // API response shape both match what every other prescription endpoint
    // (which reads via the repository) actually returns.
    const row = result[0];
    const createdPrescription = {
      id: row.id,
      patientId: row.patient_id,
      prescriberId: row.doctor_id,
      medicalRecordId: row.medical_record_id,
      medicationName: row.medication_name,
      medicationNameSnomedCode: row.medication_name_snomed_code,
      medicationNameSnomedTerm: row.medication_name_snomed_term,
      medicationNameSnomedModuleId: row.medication_name_snomed_module_id,
      medicationNameSnomedDefinitionStatus: row.medication_name_snomed_definition_status,
      dosage: row.dosage,
      frequency: row.frequency,
      duration: row.duration,
      quantity: row.quantity,
      refills: row.refills,
      instructions: row.instructions,
      isControlled: row.is_controlled,
      controlledSchedule: row.controlled_schedule,
      status: row.status,
      prescribedDate: row.prescribed_date,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    } as unknown as Prescription;

    // Fire-and-forget soft lock — never blocks prescription creation
    if (this.storeroomService && createDto.quantity) {
      (async () => {
        try {
          const [pharmacyLoc] = await (tenantDb as any).query(
            `SELECT id FROM inventory_locations WHERE location_type = 'pharmacy' LIMIT 1`,
          );
          if (!pharmacyLoc) return;
          const catalog = await this.storeroomService!.getCatalogByDrugId(
            tenantDb, createdPrescription.id,
          );
          // getCatalogByDrugId expects a drug_id; fall back to name match
          const [catalogByName] = catalog ? [catalog] : await (tenantDb as any).query(
            `SELECT id FROM storeroom_catalog WHERE name ILIKE $1 LIMIT 1`,
            [`%${createDto.medicationName}%`],
          );
          if (!catalogByName) return;
          await this.storeroomService!.reserveStock(
            tenantDb, pharmacyLoc.id, catalogByName.id,
            createDto.quantity, createdPrescription.id,
            createDto.patientId ?? null, prescriberId,
          );
        } catch (err: any) {
          this.logger.warn(`Soft lock failed for prescription ${createdPrescription.id}: ${err.message}`);
        }
      })();
    }

    // Fire-and-forget pharmacogenomics check — never blocks prescription creation
    if (this.pgxService && tenantId && createDto.patientId) {
      this.pgxService
        .checkDrug(tenantId, tenantDb, createDto.patientId, createDto.medicationName)
        .catch((err: any) => this.logger.warn(`PGx check failed for prescription ${createdPrescription.id}: ${err.message}`));
    }

    let cdssInsights: any = null;
    try {
      cdssInsights = await this.cdssHookService.handlePrescriptionCreated({
        tenantId: tenantId || 'unknown',
        tenantDb,
        prescription: createdPrescription,
      });
    } catch (error) {
      this.logger.warn(
        `CDSS hook failed for prescription ${createdPrescription.id}: ${error instanceof Error ? error.message : error}`,
      );
    }

    // Trigger workflow for prescription_created
    if (this.workflowService) {
      try {
        await this.workflowService.executeWorkflow(
          'prescription_created',
          {
            entityType: 'prescription',
            entityId: createdPrescription.id,
            patientId: createdPrescription.patientId,
            data: {
              medicationName: createdPrescription.medicationName,
              status: createdPrescription.status,
            },
          },
          tenantDb,
        );
      } catch (error) {
        this.logger.warn(`Failed to trigger workflow for prescription_created: ${error instanceof Error ? error.message : error}`);
      }
    }

    return {
      ...createdPrescription,
      cdssInsights,
      medicationSafetyReview,
    };
  }

  async findByPatient(patientId: string, tenantDb: DataSource): Promise<any> {
    try {
      const prescriptionRepository = tenantDb.getRepository(Prescription);
      
      // Load prescriptions with prescriber relation only (dispensedBy doesn't exist in entity)
      return await prescriptionRepository.find({
        where: { patientId },
        relations: ['prescriber'], // Removed 'dispensedBy' as it doesn't exist in the entity
        order: { createdAt: 'DESC' }
      }) as any;
    } catch (error) {
      this.logger.error(`Error finding prescriptions for patient ${patientId}: ${error instanceof Error ? error.message : error}`);
      // Return empty array instead of throwing to prevent breaking the UI
      return [];
    }
  }

  async cancelPrescription(id: string, tenantDb: DataSource): Promise<void> {
    const [prescription] = await (tenantDb as any).query(
      `UPDATE prescriptions SET status = 'cancelled' WHERE id = $1 AND status != 'cancelled' RETURNING id`,
      [id],
    );
    if (!prescription) throw new NotFoundException('Prescription not found or already cancelled');

    if (this.storeroomService) {
      await this.storeroomService.releaseReservationsByPrescription(tenantDb as any, id).catch(
        (err: any) => this.logger.warn(`Release reservation failed for ${id}: ${err.message}`),
      );
    }
  }

  async dispense(id: string, tenantDb: DataSource, dispensedById: string): Promise<Prescription> {
    const prescriptionRepository = tenantDb.getRepository(Prescription);
    
    const prescription = await prescriptionRepository.findOne({ where: { id } });
    if (!prescription) {
      throw new NotFoundException('Prescription not found');
    }
    
    prescription.dispensedById = dispensedById;
    prescription.dispensedAt = new Date();
    prescription.status = PrescriptionStatus.COMPLETED;
    
    return prescriptionRepository.save(prescription);
  }
}
