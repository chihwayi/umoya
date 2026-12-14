import { BadRequestException, ConflictException, Injectable, Logger, Optional } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Allergy } from '../entities/allergy.entity';
import { TenantService } from './tenant.service';
import { TerminologyService } from './terminology.service';
import { ClinicalConcurrencyService } from './clinical-concurrency.service';
import { sanitizeFreeText } from '../security/sanitize';

@Injectable()
export class AllergyService {
  private readonly logger = new Logger(AllergyService.name);

  constructor(
    private tenantService: TenantService,
    private terminologyService: TerminologyService,
    // R8 / O-001: versioned writes. @Optional + stateless fallback so no
    // configuration runs unprotected.
    @Optional() private readonly concurrency?: ClinicalConcurrencyService,
  ) {}

  private versions(): ClinicalConcurrencyService {
    return this.concurrency ?? new ClinicalConcurrencyService();
  }

  private async repo(tenantId: string): Promise<Repository<Allergy>> {
    const db = await this.tenantService.getTenantDatabase(tenantId);
    return db.getRepository(Allergy);
  }

  async findByPatient(patientId: string, tenantId: string) {
    try {
      const r = await this.repo(tenantId);
      return r.find({ where: { patientId }, order: { recordedAt: 'DESC' } });
    } catch (e) {
      return [];
    }
  }

  async replaceForPatient(
    patientId: string,
    items: Partial<Allergy>[],
    userId: string,
    tenantId: string,
    expectedVersion?: number | null,
  ): Promise<{ items: Allergy[]; version: number }> {
    try {
      const db = await this.tenantService.getTenantDatabase(tenantId);
      const repo = db.getRepository(Allergy);

      // R8 / O-001: claim the write FIRST — a stale base gets 409 with the
      // current version before a single row is deleted. Missing version is
      // 409, never an unconditional overwrite.
      const version = await this.versions().checkAndBumpList(db, patientId, 'allergies', expectedVersion);

      await repo.delete({ patientId });

      if (!items || items.length === 0) {
        return { items: [], version };
      }

      const severityConceptMap: Record<string, { code: string; term: string }> = {
        mild: { code: '255604002', term: 'Mild' },
        moderate: { code: '6736007', term: 'Moderate' },
        severe: { code: '24484000', term: 'Severe' },
      };

      const toSave: Allergy[] = [];

      for (const raw of items) {
        if (!raw) {
          continue;
        }

        const allergenConceptId =
          (raw as any).allergenSnomedConceptId ??
          (raw as any).allergenSnomedCode ??
          (raw as any).allergenConceptId ??
          (raw as any).allergenCode ??
          null;

        let allergenConcept: any = null;
        if (allergenConceptId && /^\d+$/.test(String(allergenConceptId))) {
          allergenConcept = await this.terminologyService.validateConcept(db, String(allergenConceptId));
        } else if (allergenConceptId) {
          this.logger.warn(`Received non-numeric allergen concept "${allergenConceptId}" for patient ${patientId}. Storing as free text.`);
        }

        let reactionConcept = null;
        const reactionConceptId =
          (raw as any).reactionSnomedConceptId ??
          (raw as any).reactionSnomedCode ??
          (raw as any).reactionConceptId ??
          null;

        if (reactionConceptId) {
          if (/^\d+$/.test(String(reactionConceptId))) {
            reactionConcept = await this.terminologyService.validateConcept(db, String(reactionConceptId));
          } else {
            this.logger.warn(`Received non-numeric reaction concept "${reactionConceptId}" for patient ${patientId}.`);
          }
        }

        const severityKey = (raw.severity || 'mild').toLowerCase();
        const severity = ['mild', 'moderate', 'severe'].includes(severityKey) ? (severityKey as 'mild' | 'moderate' | 'severe') : 'mild';

        toSave.push(
          repo.create({
            patientId,
            // R8 / S-006 (same mechanism): free-text allergen/reaction
            // render in other clinicians' lists — sanitize at the write
            // boundary. Structured SNOMED fields pass through untouched.
            allergen: sanitizeFreeText(allergenConcept?.term || allergenConcept?.preferredTerm || (raw as any).allergen || ''),
            allergenSnomedCode: allergenConcept?.conceptId ?? null,
            allergenSnomedTerm: allergenConcept?.term || allergenConcept?.preferredTerm || allergenConcept?.fullySpecifiedName || null,
            allergenSnomedModuleId: allergenConcept?.moduleId ?? null,
            reaction: reactionConcept?.term ?? ((raw as any).reaction ? sanitizeFreeText((raw as any).reaction) : null),
            reactionSnomedCode: reactionConcept?.conceptId ?? null,
            reactionSnomedTerm: reactionConcept?.term ?? reactionConcept?.preferredTerm ?? null,
            severity,
            severitySnomedCode: severityConceptMap[severity]?.code ?? null,
            severitySnomedTerm: severityConceptMap[severity]?.term ?? null,
            recordedBy: userId,
            verificationStatus: 'confirmed',
            clinicalStatus: 'active',
          }),
        );
      }

      if (toSave.length === 0) {
        return { items: [], version };
      }

      const saved = await repo.save(toSave);
      return { items: saved, version };
    } catch (e) {
      this.logger.error(`Failed to replace allergies for patient ${patientId}: ${e instanceof Error ? e.message : e}`);
      // R8 / O-001: version conflicts must surface as 409, not collapse
      // into the generic 400 below.
      if (e instanceof ConflictException || e instanceof BadRequestException) {
        throw e;
      }
      throw new BadRequestException('Unable to save allergies');
    }
  }
}


