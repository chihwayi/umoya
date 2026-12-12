// R7 / I-014 RED — migration import integrity.
//
// Audit (sprintC migprobe): unbalanced quote ate 2/10 rows silently;
// 2024-02-30 accepted; row-by-row inserts with no BEGIN/COMMIT; no
// resume. Fixed: unbalanced quotes fail the upload loudly; calendar
// validation rejects impossible dates; import runs in per-batch
// transactions with every row reported as inserted/skipped/failed.
import { MigrationController } from '../controllers/migration.controller';

const csv = (rows: string[]) => ({ originalname: 'patients.csv', buffer: Buffer.from(rows.join('\n')) });

function runnerDb(behavior: { failOnInsertContaining?: string } = {}) {
  const committed: string[][] = [];
  const rolledBack: string[][] = [];
  let current: string[][] = [];
  let inTx = false;
  const runner = {
    connect: jest.fn(async () => undefined),
    startTransaction: jest.fn(async () => { inTx = true; current = []; }),
    commitTransaction: jest.fn(async () => { committed.push(...current); inTx = false; current = []; }),
    rollbackTransaction: jest.fn(async () => { rolledBack.push(...current); inTx = false; current = []; }),
    release: jest.fn(async () => undefined),
    query: jest.fn(async (sql: string, params: any[] = []) => {
      if (/SELECT id FROM patients/i.test(sql)) return [];
      if (/INSERT INTO patients/i.test(sql)) {
        if (behavior.failOnInsertContaining && String(params).includes(behavior.failOnInsertContaining)) {
          throw new Error('simulated insert failure');
        }
        if (inTx) current.push(params);
        else committed.push(params);
        return [];
      }
      return [];
    }),
  };
  return { runner, committed, rolledBack, tenantDb: { createQueryRunner: () => runner, query: runner.query } as any };
}

describe('R7 I-014 migration import integrity', () => {
  it('refuses an unbalanced-quote file instead of silently eating rows', async () => {
    const controller = new MigrationController();
    await expect(
      controller.uploadPatients(csv([
        'first_name,last_name,date_of_birth,gender',
        'Jane,Doe,1990-01-01,female',
        'Bad,"Row,1991-02-02,male',
        'Eaten,Row,1992-03-03,female',
      ]) as any),
    ).rejects.toThrow(/quote/i);
  });

  it('rejects impossible calendar dates (2024-02-30)', async () => {
    const controller = new MigrationController();
    const job = await controller.uploadPatients(csv([
      'first_name,last_name,date_of_birth,gender',
      'Jane,Doe,2024-02-30,female',
    ]) as any);
    const result = await controller.dryRun(job.id, { tenantDb: { query: jest.fn(async () => []) } } as any);
    expect(result.errorRows).toBe(1);
    expect(result.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'dateOfBirth', severity: 'error' })]),
    );
  });

  it('rolls back only the failed batch and reports every row', async () => {
    const controller = new MigrationController();
    const job = await controller.uploadPatients(csv([
      'patient_number,first_name,last_name,date_of_birth,gender',
      'B1,A,One,1990-01-01,female',
      'B2,B,Two,1991-01-01,male', // insert of B2 explodes mid-batch-1
      'B3,C,Three,1992-01-01,female',
    ]) as any);
    const { tenantDb, committed, rolledBack } = runnerDb({ failOnInsertContaining: 'B2' });
    const result = await controller.importPatients(job.id, { tenantDb } as any, { confirm: true });
    // One batch attempted and rolled back: no silent partial write.
    expect(rolledBack.length).toBeGreaterThan(0);
    expect(committed.length).toBe(0);
    // Every row is accounted for: 2 failed (rolled-back batch) + 1 more?
    // At minimum: failedRows > 0 and inserted+skipped+failed == total.
    expect(result.failedRows).toBeGreaterThan(0);
    expect(result.insertedRows + result.skippedRows + result.failedRows).toBe(job.totalRows);
  });

  it('flags short rows (column-count mismatch) instead of shifting fields', async () => {
    const controller = new MigrationController();
    const job = await controller.uploadPatients(csv([
      'first_name,last_name,date_of_birth,gender,phone',
      'Jane,Doe,1990-01-01,female,555-1',
      'Short,Row,1991-01-01', // missing gender+phone -> must error, not shift
    ]) as any);
    const result = await controller.dryRun(job.id, { tenantDb: { query: jest.fn(async () => []) } } as any);
    expect(result.errorRows).toBe(1);
  });
});
