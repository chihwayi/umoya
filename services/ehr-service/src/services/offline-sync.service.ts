import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TenantService } from './tenant.service';
import { SyncQueueLog } from '../entities/sync-queue-log.entity';
import { ConflictResolverService } from './conflict-resolver.service';

interface SyncOperation {
  clientId: string;
  /** S225: stable per-op idempotency key (preferred replay-detection key). */
  clientOpId?: string;
  operationType: 'create' | 'update';
  entityType: string;
  entityId?: string;
  payload: Record<string, any>;
  clientTimestamp: string;
}

/**
 * R1 / FX-003 (O-002): terminal vs transient sync failures.
 * 'rejected' = the payload will NEVER succeed (validation-class). The client
 * must surface it and stop retrying. 'failed' = transient (DB/connectivity);
 * retry with backoff. Unknown errors default to 'failed' (retry is the safe
 * direction — a wrongly-retried op is idempotent via clientOpId; a
 * wrongly-terminal op loses clinical data).
 */
export function classifySyncFailure(e: any): 'rejected' | 'failed' {
  const msg = String(e?.message ?? e ?? '');
  if (e?.code === 'CONFLICT') return 'failed'; // handled separately upstream
  if (/unknown entity type|unsafe|not allowed|invalid|validation|bad request|required|missing|not found|does not exist|syntax error|malformed/i.test(msg)) {
    return 'rejected';
  }
  if (/connection|terminat|timeout|econn|eai_again|temporar|deadlock|serializ|try again|lock/i.test(msg)) {
    return 'failed';
  }
  if (e?.name === 'QueryFailedError') return 'rejected'; // query reached PG and PG refused the data
  return 'failed';
}

/** Postgres identifiers we allow from client payload keys — defense in depth. */
const SAFE_IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

@Injectable()
export class OfflineSyncService {
  private readonly logger = new Logger(OfflineSyncService.name);

  constructor(
    private readonly tenantService: TenantService,
    @Optional() private readonly conflictResolver?: ConflictResolverService,
  ) {}

  async processBatch(ds: DataSource, operations: SyncOperation[]) {
    const results: any[] = [];

    for (const op of operations) {
      // Idempotent replay: a device that lost power/network mid-response will
      // resend the same batch. An op already recorded as synced for this
      // (clientId, clientTimestamp, entityType) must not be applied twice.
      const replayed = await this.findSyncedReplay(ds, op);
      if (replayed) {
        results.push({
          clientTimestamp: op.clientTimestamp,
          status: 'already_synced',
          id: replayed.entityId ?? op.entityId,
        });
        continue;
      }

      const logEntry: Partial<SyncQueueLog> = {
        clientId: op.clientId,
        clientOpId: op.clientOpId,
        operationType: op.operationType,
        entityType: op.entityType,
        entityId: op.entityId as any,
        payload: op.payload,
        clientTimestamp: new Date(op.clientTimestamp),
        serverTimestamp: new Date(),
        syncStatus: 'pending',
      };

      try {
        const result = await this.applyOperation(ds, op);
        logEntry.syncStatus = result?.conflict ? 'conflict' : 'synced';
        logEntry.entityId = result?.id || op.entityId;
        if (result?.conflict) {
          logEntry.conflictDetails = result.conflict;
          results.push({ clientTimestamp: op.clientTimestamp, status: 'conflict', details: result.conflict });
        } else {
          results.push({ clientTimestamp: op.clientTimestamp, status: 'synced', id: result?.id });
        }
      } catch (e: any) {
        if (e.code === 'CONFLICT') {
          logEntry.syncStatus = 'conflict';
          logEntry.conflictDetails = e.details;
          results.push({ clientTimestamp: op.clientTimestamp, status: 'conflict', details: e.details });
        } else if (classifySyncFailure(e) === 'rejected') {
          logEntry.syncStatus = 'rejected';
          logEntry.conflictDetails = { terminal: true, reason: e.message };
          results.push({ clientTimestamp: op.clientTimestamp, status: 'rejected', terminal: true, error: e.message });
        } else {
          logEntry.syncStatus = 'failed';
          results.push({ clientTimestamp: op.clientTimestamp, status: 'failed', error: e.message });
        }
      }

      // Queue durability: every applied/conflicted/failed op leaves a log row,
      // even when the apply itself threw.
      await ds.getRepository(SyncQueueLog).save(ds.getRepository(SyncQueueLog).create(logEntry as SyncQueueLog));
    }

    return { processed: operations.length, results };
  }

  private async findSyncedReplay(ds: any, op: SyncOperation): Promise<SyncQueueLog | null> {
    try {
      // Prefer the explicit per-op idempotency key when the client sends one;
      // fall back to the (clientId, entityType, clientTimestamp) tuple for
      // pre-S225 clients.
      if (op.clientOpId) {
        const byOpId = await ds.getRepository(SyncQueueLog).findOne({
          where: { clientOpId: op.clientOpId, syncStatus: 'synced' },
        });
        if (byOpId) return byOpId;
      }
      const existing = await ds.getRepository(SyncQueueLog).findOne({
        where: {
          clientId: op.clientId,
          entityType: op.entityType,
          clientTimestamp: new Date(op.clientTimestamp),
          syncStatus: 'synced',
        },
      });
      return existing ?? null;
    } catch {
      return null;
    }
  }

  async getCheckpoint(ds: DataSource, userId: string, since: string) {
    const sinceDate = new Date(since);
    // Return entities modified since last sync — vitals, notes, prescriptions
    const [vitals, notes] = await Promise.all([
      ds.query(`SELECT * FROM vitals WHERE updated_at > $1 ORDER BY updated_at ASC LIMIT 500`, [sinceDate]).catch((e: any) => { this.logger.warn(`Offline sync vitals query failed: ${e?.message}`); return []; }),
      ds.query(`SELECT id, patient_id, updated_at FROM medical_records WHERE updated_at > $1 ORDER BY updated_at ASC LIMIT 200`, [sinceDate]).catch((e: any) => { this.logger.warn(`Offline sync medical records query failed: ${e?.message}`); return []; }),
    ]);
    return {
      checkpoint: new Date().toISOString(),
      changes: { vitals, notes },
    };
  }

  async getPendingQueue(ds: DataSource, clientId: string) {
    return ds.getRepository(SyncQueueLog).find({
      where: { clientId, syncStatus: 'pending' },
      order: { clientTimestamp: 'ASC' },
    });
  }

  private assertSafeIdentifiers(payload: Record<string, any>): void {
    for (const key of Object.keys(payload)) {
      if (!SAFE_IDENTIFIER.test(key)) {
        throw new Error(`Invalid field name in sync payload: ${key}`);
      }
    }
  }

  private async applyOperation(ds: any, op: SyncOperation): Promise<any> {
    const entityToTable: Record<string, string> = {
      vitals: 'vitals',
      medical_record: 'medical_records',
      prescription: 'prescriptions',
      lab_order: 'lab_orders',
    };
    const table = entityToTable[op.entityType];
    if (!table) throw new Error(`Unknown entity type: ${op.entityType}`);

    // Payload keys are interpolated as SQL identifiers — validate them.
    this.assertSafeIdentifiers(op.payload);

    if (op.operationType === 'create') {
      // R4 / FX-013 + FX-014 — offline-then-sync replay uses THE gate.
      // A prescription queued offline is re-verified server-side at replay
      // against CURRENT meds/allergies (which may have changed since capture).
      // Blocks are terminal rejections surfaced to the clinician (FX-003
      // pattern), never silent and never infinite-retry. The capturing
      // client must record the prescriber's identity AND role in the payload;
      // a missing role fails closed (see FX-023 on-device base / hard-block).
      if (table === 'prescriptions') {
        const p = op.payload ?? {};
        const newMed = p.medication_name ?? p.medicationName ?? p.orderName;
        const patientId = p.patient_id ?? p.patientId;
        const prescriber = p.doctor_id ?? p.doctorId ?? p.prescriber_id ?? p.prescriberId ?? p.created_by ?? p.createdBy;
        const role = p.prescriber_role ?? p.prescriberRole ?? p.role;
        if (newMed && patientId) {
          const { loadPrescribingSafetyContext } = await import('./prescribing-safety-context');
          const { enforcePrescribingSafety } = await import('./prescribing-safety');
          const ctx = await loadPrescribingSafetyContext(ds as any, String(patientId));
          enforcePrescribingSafety(
            {
              path: 'offline-replay',
              patientId: String(patientId),
              newMedication: String(newMed),
              currentMedications: ctx.currentMedications,
              allergies: ctx.allergies,
            },
            { userId: prescriber ? String(prescriber) : '', role: role ? String(role) : '' },
            p.override_reason ?? p.overrideReason ?? p.confirmed_interactions_not_checked ?? p.confirmedInteractionsNotChecked
              ? {
                  reason: String(p.override_reason ?? p.overrideReason ?? ''),
                  confirmedAllergyUnknown: Boolean(p.confirmed_allergy_unknown ?? p.confirmedAllergyUnknown),
                  confirmedInteractionsNotChecked: Boolean(p.confirmed_interactions_not_checked ?? p.confirmedInteractionsNotChecked),
                }
              : undefined,
          );
        }
      }
      const cols = Object.keys(op.payload).join(', ');
      const vals = Object.values(op.payload);
      const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
      const result = await ds.query(
        `INSERT INTO ${table} (${cols}) VALUES (${placeholders}) ON CONFLICT DO NOTHING RETURNING id`,
        vals
      );
      return result[0];
    }

    if (op.operationType === 'update' && op.entityId) {
      // Conflict-aware update: when the server row changed after the client's
      // edit, resolve through the ConflictResolverService (safe-merge, safety
      // fields queued for clinician review) instead of blindly overwriting.
      if (this.conflictResolver) {
        const [serverRow] = await ds.query(`SELECT * FROM ${table} WHERE id = $1`, [op.entityId]);
        if (!serverRow) {
          throw new Error(`Entity not found for update: ${op.entityType}/${op.entityId}`);
        }
        const serverTs = serverRow.updated_at ? new Date(serverRow.updated_at).getTime() : 0;
        const clientTs = new Date(op.clientTimestamp).getTime();

        if (serverTs > clientTs) {
          const clientVersion = { ...op.payload, updated_at: op.clientTimestamp };
          const conflict = await this.conflictResolver.resolveConflict(
            table,
            op.entityId,
            clientVersion,
            serverRow,
            ds,
            serverRow.patient_id,
          );

          if (conflict.resolution === 'rejected' || conflict.resolution === 'server_wins' || conflict.resolution === 'queued_for_review') {
            return {
              id: op.entityId,
              conflict: {
                resolution: conflict.resolution,
                queuedConflictIds: conflict.queuedConflictIds,
              },
            };
          }

          // merge: apply only the merged client-visible fields from the payload.
          const mergedUpdates: Record<string, any> = {};
          for (const key of Object.keys(op.payload)) {
            if (conflict.merged && key in conflict.merged) {
              mergedUpdates[key] = (conflict.merged as any)[key];
            }
          }
          if (Object.keys(mergedUpdates).length === 0) {
            return { id: op.entityId };
          }
          const updates = Object.keys(mergedUpdates).map((k, i) => `${k} = $${i + 1}`).join(', ');
          const vals = [...Object.values(mergedUpdates), op.entityId];
          await ds.query(`UPDATE ${table} SET ${updates} WHERE id = $${vals.length}`, vals);
          return { id: op.entityId };
        }
      }

      const updates = Object.entries(op.payload).map(([k], i) => `${k} = $${i + 1}`).join(', ');
      const vals = [...Object.values(op.payload), op.entityId];
      await ds.query(`UPDATE ${table} SET ${updates} WHERE id = $${vals.length}`, vals);
      return { id: op.entityId };
    }

    throw new Error(`Unsupported operation: ${op.operationType}`);
  }
}
