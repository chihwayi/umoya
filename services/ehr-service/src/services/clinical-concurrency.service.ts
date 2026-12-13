import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prescription } from '../entities/prescription.entity';

// R8 / O-001 — ONE optimistic-concurrency mechanism for clinical writes.
//
// Two offline clients editing the same list silently last-write-wins
// without this (audit repro: an allergy entry reverted with no conflict
// surfaced). Rules:
//   - Whole-list replaces (allergies, problems) version in
//     `clinical_list_versions(patient_id, list_type)` (UNIQUE pair).
//     Writers supply the base version they read; a stale base gets 409
//     carrying the current server state for the merge UI.
//   - Single-row content updates (prescriptions) version via the row's
//     `version` column with an atomic check-and-bump UPDATE.
//   - Missing version on a write is 409 VERSION_REQUIRED, never an
//     unconditional overwrite (fail closed — old silent-LWW clients get
//     a loud conflict, not a quiet win).
//   - First-ever write uses base version 0. The check-and-bump is a
//     single conditional UPDATE, so concurrent racers cannot both win.
export type ClinicalListType = 'allergies' | 'problems' | 'medications';

export interface VersionConflict {
  code: 'VERSION_CONFLICT' | 'VERSION_REQUIRED';
  message: string;
  currentVersion: number;
}

@Injectable()
export class ClinicalConcurrencyService {
  async getListVersion(db: any, patientId: string, listType: ClinicalListType): Promise<number> {
    const rows = await db.query(
      `SELECT version FROM clinical_list_versions WHERE patient_id = $1 AND list_type = $2`,
      [patientId, listType],
    );
    return rows?.length ? Number(rows[0].version) : 0;
  }

  /**
   * Atomically check the base version and bump. Returns the new version.
   * Throws ConflictException (status 409) carrying the current version
   * when the base is stale or missing.
   */
  async checkAndBumpList(
    db: any,
    patientId: string,
    listType: ClinicalListType,
    expectedVersion: number | undefined | null,
  ): Promise<number> {
    if (expectedVersion === undefined || expectedVersion === null) {
      const current = await this.getListVersion(db, patientId, listType);
      throw new ConflictException({
        code: 'VERSION_REQUIRED',
        message: `Concurrent-write protection: ${listType} for this patient requires the base version (read it first, currently ${current})`,
        currentVersion: current,
      });
    }
    const bumped = await db.query(
      `UPDATE clinical_list_versions SET version = version + 1, updated_at = NOW()
       WHERE patient_id = $1 AND list_type = $2 AND version = $3
       RETURNING version`,
      [patientId, listType, expectedVersion],
    );
    if (bumped?.length) return Number(bumped[0].version);
    if (Number(expectedVersion) === 0) {
      // First-ever write: claim version 1. A concurrent first-writer wins
      // the UNIQUE pair and this insert affects 0 rows -> 409 below.
      const inserted = await db.query(
        `INSERT INTO clinical_list_versions (patient_id, list_type, version)
         VALUES ($1, $2, 1)
         ON CONFLICT (patient_id, list_type) DO NOTHING
         RETURNING version`,
        [patientId, listType],
      );
      if (inserted?.length) return 1;
    }
    const current = await this.getListVersion(db, patientId, listType);
    throw new ConflictException({
      code: 'VERSION_CONFLICT',
      message: `Concurrent-write conflict: ${listType} changed since base version ${expectedVersion} (current ${current}); refetch and merge`,
      currentVersion: current,
    });
  }

  /**
   * Atomic check-and-bump for a single prescription row's content update.
   * Builds the patch from the locked row, then applies it with a
   * conditional UPDATE (id AND version) so a lost race still fails with
   * 409 instead of silently winning. Returns the new version; callers
   * re-read the row for mapping. Stale/missing base -> 409 carrying the
   * current version for the merge UI.
   *
   * Repository-based (not raw SQL) so entity camelCase properties map
   * to their snake_case columns through TypeORM rather than by hand.
   */
  async checkAndBumpPrescription(
    db: any,
    prescriptionId: string,
    expectedVersion: number | undefined | null,
    buildPatch: (row: any) => Record<string, any>,
  ): Promise<number> {
    const repository = db.getRepository(Prescription);
    const current = await repository.findOne({ where: { id: prescriptionId } });
    if (!current) {
      throw new NotFoundException('Prescription not found');
    }
    const currentVersion = Number(current.version ?? 1);
    if (expectedVersion === undefined || expectedVersion === null) {
      throw new ConflictException({
        code: 'VERSION_REQUIRED',
        message:
          `Concurrent-write protection: prescription update requires the base version ` +
          `(currently ${currentVersion}; read it first, e.g. meta.versionId)`,
        currentVersion,
      });
    }
    if (!Number.isInteger(expectedVersion) || Number(expectedVersion) !== currentVersion) {
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message:
          `Concurrent-write conflict: prescription changed since base version ${expectedVersion} ` +
          `(current ${currentVersion}); refetch and merge`,
        currentVersion,
      });
    }
    const patch = buildPatch(current);
    const result = await repository.update(
      { id: prescriptionId, version: currentVersion } as any,
      { ...patch, version: currentVersion + 1 } as any,
    );
    if (!result || (result.affected ?? 0) === 0) {
      // Lost a race between the version read and the bump: re-read and
      // report the winner's version rather than pretending we won.
      const fresh = await repository.findOne({ where: { id: prescriptionId } });
      const winner = Number(fresh?.version ?? currentVersion);
      throw new ConflictException({
        code: 'VERSION_CONFLICT',
        message:
          `Concurrent-write conflict: prescription changed since base version ${expectedVersion} ` +
          `(current ${winner}); refetch and merge`,
        currentVersion: winner,
      });
    }
    return currentVersion + 1;
  }
}
