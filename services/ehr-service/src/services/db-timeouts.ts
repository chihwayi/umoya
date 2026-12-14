// R9 / REL-003 — the ONE database timeout mechanism.
//
// Audit: a DB outage makes callers hang rather than fail fast. The three
// failure modes are (a) TCP connect blackholes (initialize() never
// settles), (b) accepted connections that never answer (query hangs), and
// (c) unbounded pools. This module fixes all three in one place:
//   - pgPoolTimeouts(): pool-level bounds handed to BOTH DataSources
//     (master + per-tenant) via `extra` — connectionTimeoutMillis aborts
//     blackholed connects, query_timeout aborts client-waits, and
//     statement_timeout aborts the backend so a timed-out caller does not
//     leave a runaway query holding locks.
//   - withDbTimeout(): bounds an already-issued async operation (connect,
//     readiness ping, registry lookup) so outages surface as fast typed
//     failures instead of hangs. The timer is always cleared on settle.
/** Typed failure for a DB operation that exceeded its budget. */
export class DbTimeoutError extends Error {
  readonly code = 'DB_TIMEOUT';
  constructor(
    public readonly operation: string,
    public readonly timeoutMs: number,
  ) {
    super(`DB operation '${operation}' exceeded ${timeoutMs}ms — failing fast instead of hanging`);
  }
}

/** Budget for establishing a new DB connection (blackholed host). */
export const DB_CONNECT_TIMEOUT_MS = 5000;
/** Budget for a single registry/tenant query. */
export const DB_QUERY_TIMEOUT_MS = 10000;
/** Budget for the readiness probe — must answer fast or report unready. */
export const READINESS_TIMEOUT_MS = 3000;

/** Pool-level bounds for node-pg (passed as TypeORM DataSource `extra`). */
export function pgPoolTimeouts(): {
  connectionTimeoutMillis: number;
  query_timeout: number;
  statement_timeout: number;
} {
  return {
    connectionTimeoutMillis: DB_CONNECT_TIMEOUT_MS,
    query_timeout: DB_QUERY_TIMEOUT_MS,
    statement_timeout: DB_QUERY_TIMEOUT_MS,
  };
}

/**
 * Race `work` against a budget. Rejects with DbTimeoutError on expiry;
 * the timer is cleared whichever way `work` settles (no handle leaks).
 */
export function withDbTimeout<T>(work: Promise<T>, ms: number, operation: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new DbTimeoutError(operation, ms)), ms);
    timer.unref?.();
  });
  return Promise.race([work, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}
