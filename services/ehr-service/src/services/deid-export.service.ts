import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  deidentifyBatch as canonicalBatch,
  deidentifyRecord as canonicalRecord,
  requireResearchSalts,
  type DeidAccessor,
  type DeidLinkage,
} from './deidentify';

export interface DeidExportRequest {
  cohortPatients: any[];
  fields?: string[];
  requestedBy: DeidAccessor;
  tenantId: string;
  cohortId?: string;
  db: any;
  /** Ethics-approved linkage scope; absent = unlinkable per-export IDs. */
  linkage?: DeidLinkage;
  /** Free text stays suspended unless explicitly approved + purpose-bound. */
  freeText?: 'scrub' | 'drop';
  /** Small-cell floor (default 5, same as the research portal). */
  minRows?: number;
  purpose?: string;
}

/**
 * R6 / FX-020 (RES-001/RES-002): cohort export through THE canonical
 * de-identification function — the legacy 12-key list, the _at passthrough,
 * and the raw-notes passthrough are deleted. Salts fail closed at
 * construction (no defaults, no fallbacks). Small cells suppress.
 */
@Injectable()
export class DeidExportService {
  private readonly pseudoSalt: string;

  constructor() {
    // Both salts validated (never defaulted); date salt reserved (year
    // truncation needs no salt) — see deidentify.ts.
    this.pseudoSalt = requireResearchSalts(process.env).pseudoSalt;
  }

  /** Canonical single-record path (replaces the legacy hand-map). */
  deidentifyRecord(
    record: any,
    context: { accessor: DeidAccessor; tenantId: string; freeText?: 'scrub' | 'drop'; linkage?: DeidLinkage },
  ): any {
    const out = canonicalRecord(record, {
      accessor: context.accessor,
      tenantId: context.tenantId,
      salts: { pseudoSalt: this.pseudoSalt, dateSalt: 'reserved-unused' },
      freeText: context.freeText ?? 'drop',
      linkage: context.linkage,
    });
    // Back-compat alias for the previous output key.
    return { ...out, pseudo_patient_id: out.pseudo_id };
  }

  async exportCohortDeidentified(args: DeidExportRequest): Promise<{
    downloadToken: string;
    rowCount: number;
    records: any[];
    suppressed: boolean;
    freeTextSuspended: boolean;
    purpose?: string;
  }> {
    const batch = canonicalBatch(
      (args.cohortPatients ?? []).map((patient) => {
        if (!args.fields || args.fields.length === 0) return patient;
        const allowed = new Set(args.fields);
        return Object.fromEntries(Object.entries(patient).filter(([k]) => allowed.has(k)));
      }),
      {
        accessor: args.requestedBy,
        tenantId: args.tenantId,
        salts: { pseudoSalt: this.pseudoSalt, dateSalt: 'reserved-unused' },
        freeText: args.freeText ?? 'drop',
        linkage: args.linkage,
      },
      args.minRows ?? 5,
    );

    const downloadToken = randomBytes(32).toString('hex');
    if (batch.suppressed) {
      await args.db.query(
        `INSERT INTO deid_export_log (cohort_id, requested_by, row_count, download_token) VALUES ($1, $2, $3, $4)`,
        [args.cohortId ?? null, args.requestedBy.userId, 0, downloadToken],
      );
      return {
        downloadToken,
        rowCount: 0,
        records: [],
        suppressed: true,
        freeTextSuspended: true,
        purpose: args.purpose,
      };
    }

    const records = batch.records.map((r) => ({ ...r, pseudo_patient_id: r.pseudo_id }));
    await args.db.query(
      `INSERT INTO deid_export_log (cohort_id, requested_by, row_count, download_token) VALUES ($1, $2, $3, $4)`,
      [args.cohortId ?? null, args.requestedBy.userId, records.length, downloadToken],
    );
    return {
      downloadToken,
      rowCount: records.length,
      records,
      suppressed: false,
      freeTextSuspended: batch.freeTextSuspended,
      purpose: args.purpose,
    };
  }
}
