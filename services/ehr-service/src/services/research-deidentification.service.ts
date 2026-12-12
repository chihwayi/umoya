import { Injectable } from '@nestjs/common';
import { createHmac } from 'crypto';
import {
  deidentifyBatch as canonicalBatch,
  deidentifyRecord as canonicalRecord,
  requireResearchSalts,
  type DeidAccessor,
  type DeidLinkage,
} from './deidentify';

/**
 * R6 / FX-020 (RES-002): no defaults, no fallbacks. Salts are validated at
 * construction — missing, short, default-shaped, or identical salts throw
 * outside dev (same fail-closed-at-boot pattern R1 established for
 * ENCRYPTION_KEY; main.ts asserts this before listening too).
 */
function loadSalts(): { pseudoSalt: string; dateSalt: string } {
  return requireResearchSalts(process.env);
}

export interface DeidentifyOptions {
  tenantId: string;
  accessor: DeidAccessor;
  freeText?: 'scrub' | 'drop';
  exportId?: string;
  linkage?: DeidLinkage;
  allowAnonymous?: boolean;
  minRows?: number;
}

@Injectable()
export class ResearchDeidentificationService {
  private readonly pseudoSalt: string;

  constructor() {
    const salts = loadSalts();
    // dateShiftSalt is validated (never defaulted) but reserved: the
    // canonical mechanism truncates dates to year, which needs no salt.
    this.pseudoSalt = salts.pseudoSalt;
  }

  /**
   * R6 / FX-020: thin adapter over the canonical mechanism — the legacy
   * 25-key list, the full_name/age leaks, and the date-shift are gone.
   * tenantId + accessor are REQUIRED (omission throws, never skips).
   */
  deidentifyRecord(record: Record<string, any>, options: DeidentifyOptions): Record<string, any> {
    return canonicalRecord(record, {
      accessor: options.accessor,
      tenantId: options.tenantId,
      salts: { pseudoSalt: this.pseudoSalt, dateSalt: 'reserved-unused' },
      freeText: options.freeText ?? 'drop',
      exportId: options.exportId,
      linkage: options.linkage,
      allowAnonymous: options.allowAnonymous,
    });
  }

  deidentifyBatch(
    rows: Record<string, any>[],
    options: DeidentifyOptions & { minRows?: number },
  ): { records: Record<string, any>[]; suppressed: boolean; totalInput: number; minRows: number; freeTextSuspended: boolean } {
    return canonicalBatch(rows, {
      accessor: options.accessor,
      tenantId: options.tenantId,
      salts: { pseudoSalt: this.pseudoSalt, dateSalt: 'reserved-unused' },
      freeText: options.freeText ?? 'drop',
      exportId: options.exportId,
      linkage: options.linkage,
      allowAnonymous: options.allowAnonymous,
    }, options.minRows ?? 5);
  }

  deidentifyCohortData(data: any[], options: DeidentifyOptions): any[] {
    const out = this.deidentifyBatch(data, options);
    return out.records;
  }

  /** Retained for compatibility: key derivation moved into deidentify.ts. */
  computePseudoId(patientId: string, tenantId: string, scope: string): string {
    const tenantSalt = createHmac('sha256', this.pseudoSalt).update(`tenant:${tenantId}`).digest('hex');
    return createHmac('sha256', tenantSalt).update(`${patientId}:${scope}`).digest('hex').substring(0, 16);
  }
}
