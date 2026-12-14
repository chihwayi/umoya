// R9 / P-009 RED — shared queue display minimization.
//
// Audit: GET /queue/today returns every patient's full name (plus patient_id
// via cq.*) to any JWT bearer — a shared display leaks other patients'
// identifying information. Fixed: the board query returns queue_number,
// status, and wait times only; names stay in a staff-only variant used
// solely for the role-gated nurse-room broadcast (gateway join is
// NURSE_ROLES-gated + patient rooms are R2-checked).
import { QueueService } from './queue.service';

function mockDb() {
  const queries: string[] = [];
  const query = jest.fn(async (sql: string) => {
    queries.push(sql.replace(/\s+/g, ' '));
    return [{ queue_number: 3, status: 'waiting', estimated_wait_minutes: 20 }];
  });
  return { db: { query } as any, queries };
}

describe('R9 P-009 queue board minimization', () => {
  it('the public board carries no identifying information', async () => {
    const { db, queries } = mockDb();
    const rows = await new QueueService().getTodayQueue(db);
    const sql = queries[0].toLowerCase();
    expect(sql).not.toContain('patient_name');
    expect(sql).not.toContain('first_name');
    expect(sql).not.toContain('last_name');
    expect(sql).not.toContain('cq.*');
    // No identifiers leak through the returned rows either.
    for (const row of rows) {
      expect(row.patient_name).toBeUndefined();
      expect(row.patient_id).toBeUndefined();
      expect(row.first_name).toBeUndefined();
    }
    expect(rows[0]).toMatchObject({ queue_number: 3, status: 'waiting' });
  });

  it('the staff variant still carries names for the nurse broadcast', async () => {
    const { db, queries } = mockDb();
    const rows = await new QueueService().getTodayQueueForStaff(db);
    expect(queries[0].toLowerCase()).toContain('patient_name');
    expect(rows).toBeDefined();
  });
});
