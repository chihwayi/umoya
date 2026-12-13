// R8 / S-007 RED — audit-write dead letter + alert + hostile logging.
//
// Audit: audit-log writes can silently fail (caught → logger.error only,
// or bare `return` for non-UUID callers) — a dropped audit entry is
// indistinguishable from "nothing happened". Fixed: every failed audit
// write lands in the `audit_dead_letter` table with RAW identifiers as
// text (hostile input preserved, never the cause of a second failure),
// a failure-rate alert is logged, and the dead-letter write itself never
// throws.
import { HipaaAuditService, HipaaAuditAction } from './hipaa-audit.service';

function masterDb(behavior: { saveThrows?: boolean } = {}) {
  const deadLetters: any[] = [];
  const baseImpl = async (sql: string, params: any[] = []) => {
    if (/insert into audit_dead_letter/i.test(sql)) {
      deadLetters.push(params);
      return [];
    }
    if (/select count/i.test(sql)) return [{ cnt: 0 }];
    return [];
  };
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    // The main audit write is a raw INSERT (not the repository save).
    if (behavior.saveThrows && /insert into hipaa_audit_logs/i.test(sql)) {
      throw new Error('audit table unavailable');
    }
    return baseImpl(sql, params);
  });
  const save = jest.fn(async (entry: any) => {
    if (behavior.saveThrows) throw new Error('audit table unavailable');
    return entry;
  });
  return {
    deadLetters,
    query,
    db: { getRepository: () => ({ create: (x: any) => x, save }), query } as any,
  };
}

describe('R8 S-007 audit dead letter', () => {
  it('dead-letters when the audit insert fails (never silent)', async () => {
    const { db, deadLetters } = masterDb({ saveThrows: true });
    const svc = new HipaaAuditService();
    await svc.logPhiAccess(
      db, 'user-1', 'Dr A', 'doctor',
      HipaaAuditAction.PATIENT_VIEW, 'chart', 'r-1', 'patient-1',
      '10.0.0.1', 'jest',
    );
    expect(deadLetters.length).toBe(1);
    expect(String(deadLetters[0])).toContain('patient-1');
  });

  it('preserves hostile/malformed identifiers as raw text (logger never fails)', async () => {
    const { db, deadLetters } = masterDb({ saveThrows: true });
    const svc = new HipaaAuditService();
    await expect(
      svc.logPhiAccess(
        db, `x' OR '1'='1`, 'Dr <script>alert(1)</script>', 'doctor',
        HipaaAuditAction.PATIENT_VIEW, 'chart', `r'--`, `p'--`,
        'evil', 'x'.repeat(5000),
      ),
    ).resolves.toBeUndefined();
    expect(deadLetters.length).toBe(1);
    expect(String(deadLetters[0])).toContain(`x' OR '1'='1`);
  });

  it('dead-letters non-UUID callers instead of silently returning', async () => {
    const { db, deadLetters } = masterDb();
    const svc = new HipaaAuditService();
    await svc.logPhiAccess(
      db, 'legacy-batch-job', 'batch', 'system',
      HipaaAuditAction.DATA_EXPORT, 'report', 'r-9', undefined,
      '10.0.0.2', 'batch',
    );
    // No silent return: either a real audit row or a dead-letter row.
    expect(deadLetters.length).toBe(1);
    expect(String(deadLetters[0])).toContain('legacy-batch-job');
  });
});
