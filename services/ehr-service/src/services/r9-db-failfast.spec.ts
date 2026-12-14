// R9 / REL-003 RED — DB fail-fast + honest readiness.
//
// Audit: a DB outage makes callers hang rather than fail fast, and the
// readiness probe does not honestly reflect DB health. Fixed: one timeout
// mechanism (db-timeouts.ts) — pool-level statement/query/connect timeouts
// on both DataSources, a bounded race around tenant-connect initialize and
// the readiness ping, so outages surface as fast failures (null/503) instead
// of hangs.
import {
  DbTimeoutError,
  withDbTimeout,
  pgPoolTimeouts,
  READINESS_TIMEOUT_MS,
} from './db-timeouts';
import { TenantService } from './tenant.service';

const hanging = () => new Promise<never>(() => {});

describe('R9 REL-003 timeout primitive', () => {
  it('passes fast work through untouched', async () => {
    await expect(withDbTimeout(Promise.resolve('ok'), 1000, 'test')).resolves.toBe('ok');
  });

  it('fails fast with a typed error when the DB hangs', async () => {
    const start = Date.now();
    await expect(withDbTimeout(hanging(), 100, 'test-hang')).rejects.toBeInstanceOf(DbTimeoutError);
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('carries a machine-readable code for logging/mapping', async () => {
    const err = await withDbTimeout(hanging(), 50, 'lbl').catch((e) => e);
    expect(err.code).toBe('DB_TIMEOUT');
    expect(String(err.message)).toContain('lbl');
  });

  it('pool options bound connect, query, and statement time', () => {
    const extra = pgPoolTimeouts();
    expect(extra.connectionTimeoutMillis).toBeGreaterThan(0);
    expect(extra.query_timeout).toBeGreaterThan(0);
    expect(extra.statement_timeout).toBeGreaterThan(0);
  });
});

describe('R9 REL-003 fail-fast wiring', () => {
  it('readiness returns false fast when the master DB hangs', async () => {
    const svc = new TenantService();
    (svc as any).masterDb = { query: jest.fn(hanging) };
    const start = Date.now();
    await expect(svc.pingMasterDb()).resolves.toBe(false);
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(READINESS_TIMEOUT_MS + 2000);
  });

  it('tenant resolution returns null fast when the master DB hangs', async () => {
    const svc = new TenantService();
    (svc as any).masterDb = { query: jest.fn(hanging) };
    const start = Date.now();
    await expect(svc.getTenantDatabase('some-subdomain')).resolves.toBeNull();
    // Bounded by DB_QUERY_TIMEOUT_MS (fail-fast), not by jest's default 5s.
    expect(Date.now() - start).toBeLessThan(15000);
  }, 20000);
});
