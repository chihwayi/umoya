import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface NightlyJob {
  name: string;
  /** Hours after a success before the next one is due (cron period + grace). */
  intervalHours: number;
}

/**
 * R9 / REL-004 — the nightly jobs covered by the dead-man switch. Daily
 * crons get 26h windows (24h + 2h grace); the hourly reminder job gets 2h.
 * High-frequency jobs (dhis2 hourly, post-visit ingestion every 2 min) are
 * deliberately excluded: their own error logs + process liveness cover
 * them, and a 2-minute heartbeat would flap the switch.
 */
export const NIGHTLY_JOBS: NightlyJob[] = [
  { name: 'care-gap-detection', intervalHours: 26 },
  { name: 'mortality-sweep', intervalHours: 26 },
  { name: 'risk-sweep', intervalHours: 26 },
  { name: 'adherence-nudge', intervalHours: 26 },
  { name: 'appointment-reminders', intervalHours: 2 },
];

/** Re-alert suppression (same in-memory pattern as R8's audit alert). */
const REALERT_SUPPRESS_MS = 24 * 3600e3;

export interface OverdueJob {
  jobName: string;
  hoursSinceSuccess: number | null;
  intervalHours: number;
}

/**
 * Dead-man switch for nightly jobs: jobs upsert job_heartbeats on success;
 * the next run checks the previous heartbeat first, so a silent non-run
 * becomes an error log (the codebase's alert channel) instead of silence.
 * Granularity is per tenant DB — one tenant's silent failure cannot hide
 * behind another's success.
 */
@Injectable()
export class NightlyJobWatchdogService {
  private readonly logger = new Logger(NightlyJobWatchdogService.name);
  private lastAlertedAt = new Map<string, number>();

  async recordHeartbeat(
    db: DataSource,
    jobName: string,
    durationMs?: number,
    nowMs: number = Date.now(),
  ): Promise<void> {
    await db.query(
      `INSERT INTO job_heartbeats (job_name, last_success_at, last_duration_ms, expected_interval_hours)
       VALUES ($1, to_timestamp($2 / 1000.0), $3, $4)
       ON CONFLICT (job_name) DO UPDATE
         SET last_success_at = EXCLUDED.last_success_at,
             last_duration_ms = EXCLUDED.last_duration_ms,
             expected_interval_hours = EXCLUDED.expected_interval_hours`,
      [jobName, nowMs, durationMs ?? null, this.intervalFor(jobName)],
    );
  }

  async checkOverdue(
    db: DataSource,
    jobs: NightlyJob[] = NIGHTLY_JOBS,
    nowMs: number = Date.now(),
  ): Promise<{ overdue: OverdueJob[]; alerted: string[] }> {
    const rows: Array<{ job_name: string; last_success_at: string | Date | null }> =
      await db.query(`SELECT job_name, last_success_at FROM job_heartbeats`);
    const byName = new Map(rows.map((r) => [r.job_name, r]));
    const overdue: OverdueJob[] = [];
    const alerted: string[] = [];
    for (const job of jobs) {
      const row = byName.get(job.name);
      const at = row?.last_success_at ? new Date(row.last_success_at).getTime() : NaN;
      const hoursSince = Number.isFinite(at) ? (nowMs - at) / 3600e3 : null;
      if (hoursSince === null || hoursSince > job.intervalHours) {
        overdue.push({ jobName: job.name, hoursSinceSuccess: hoursSince, intervalHours: job.intervalHours });
        const last = this.lastAlertedAt.get(job.name) ?? -Infinity;
        if (nowMs - last >= REALERT_SUPPRESS_MS) {
          this.lastAlertedAt.set(job.name, nowMs);
          this.logger.error(
            `Nightly job dead-man: '${job.name}' has not reported success in ` +
              `${hoursSince === null ? 'never' : `${hoursSince.toFixed(1)}h`} ` +
              `(window ${job.intervalHours}h) — last run may have failed silently.`,
          );
          alerted.push(job.name);
        }
      }
    }
    return { overdue, alerted };
  }

  private intervalFor(jobName: string): number {
    return NIGHTLY_JOBS.find((j) => j.name === jobName)?.intervalHours ?? 26;
  }
}
