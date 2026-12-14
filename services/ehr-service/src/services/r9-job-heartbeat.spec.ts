// R9 / REL-004 RED — nightly-job dead-man switch.
//
// Audit: scheduled jobs (e.g. care-gap detection) can silently fail to run
// with nothing surfacing it. Fixed: one heartbeat mechanism — each nightly
// job upserts job_heartbeats on success; at the next run it first checks the
// previous heartbeat, and an overdue/missing one is error-logged (the
// codebase's alert channel, same as R8's audit failure-rate alert) instead
// of staying silent. High-frequency jobs (dhis2 hourly, ingestion every
// 2 min) are out of scope: their own error logs + liveness cover them.
import {
  NightlyJobWatchdogService,
  NIGHTLY_JOBS,
  type NightlyJob,
} from './job-heartbeat.service';

function mockDb(rows: Record<string, any>[]) {
  const queries: Array<{ sql: string; params: any[] }> = [];
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    queries.push({ sql: sql.replace(/\s+/g, ' '), params });
    if (/from job_heartbeats/i.test(sql)) return rows;
    return [];
  });
  return { db: { query } as any, queries };
}

const NOW = new Date('2026-03-02T02:00:00Z').getTime();
const hoursAgo = (h: number) => new Date(NOW - h * 3600e3).toISOString();
const catalog: NightlyJob[] = [{ name: 'care-gap-detection', intervalHours: 26 }];

describe('R9 REL-004 dead-man switch', () => {
  it('a fresh heartbeat is not overdue', async () => {
    const { db } = mockDb([{ job_name: 'care-gap-detection', last_success_at: hoursAgo(2) }]);
    const svc = new NightlyJobWatchdogService();
    const { overdue, alerted } = await svc.checkOverdue(db, catalog, NOW);
    expect(overdue).toEqual([]);
    expect(alerted).toEqual([]);
  });

  it('a stale heartbeat is overdue and alerted once', async () => {
    const { db } = mockDb([{ job_name: 'care-gap-detection', last_success_at: hoursAgo(50) }]);
    const svc = new NightlyJobWatchdogService();
    const first = await svc.checkOverdue(db, catalog, NOW);
    expect(first.overdue).toHaveLength(1);
    expect(first.overdue[0]).toMatchObject({ jobName: 'care-gap-detection' });
    expect(first.alerted).toEqual(['care-gap-detection']);
    // Same window again: still overdue, but not re-alerted (24h throttle).
    const second = await svc.checkOverdue(db, catalog, NOW + 3600e3);
    expect(second.overdue).toHaveLength(1);
    expect(second.alerted).toEqual([]);
  });

  it('a job that never reported is overdue', async () => {
    const { db } = mockDb([]);
    const svc = new NightlyJobWatchdogService();
    const { overdue, alerted } = await svc.checkOverdue(db, catalog, NOW);
    expect(overdue).toEqual([{ jobName: 'care-gap-detection', hoursSinceSuccess: null, intervalHours: 26 }]);
    expect(alerted).toEqual(['care-gap-detection']);
  });

  it('heartbeats upsert on success', async () => {
    const { db, queries } = mockDb([]);
    await new NightlyJobWatchdogService().recordHeartbeat(db, 'care-gap-detection', 1234, NOW);
    const insert = queries.find((q) => /insert into job_heartbeats/i.test(q.sql));
    expect(insert).toBeDefined();
    expect(insert!.sql).toMatch(/on conflict \(job_name\)/i);
    expect(insert!.params[0]).toBe('care-gap-detection');
  });

  it('the nightly catalog covers the daily jobs with sane windows', () => {
    const names = NIGHTLY_JOBS.map((j) => j.name);
    for (const expected of ['care-gap-detection', 'mortality-sweep', 'risk-sweep', 'adherence-nudge', 'appointment-reminders']) {
      expect(names).toContain(expected);
    }
    for (const job of NIGHTLY_JOBS) {
      expect(job.intervalHours).toBeGreaterThan(0);
    }
  });
});
