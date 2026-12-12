// R7 / I-010 + I-011 + I-018 RED — DHIS2 MODE banner, honest trigger,
// and consent-gated push.
//
// Audit: mock mode is the silent default (masquerades as live sync);
// "real-time" sync is actually manual-or-hourly; syncPatients pushes all
// isActive patients with no hasActiveConsent check.
import { Dhis2Service } from './dhis2.service';

function tenantServiceMock(tenantConfig: any) {
  return { getTenantDhis2Config: jest.fn().mockResolvedValue(tenantConfig) } as any;
}

function tenantDbMock(patients: any[], consentCounts: Record<string, number>) {
  const logs: any[] = [];
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').toLowerCase();
    if (s.includes('patient_consent_records')) {
      const pid = params[0];
      const cnt = consentCounts[pid] ?? 0;
      return [{ cnt }];
    }
    if (s.includes('insert into dhis2_sync_log')) {
      logs.push({ sql, params });
      return [];
    }
    if (s.includes('from dhis2_')) return [];
    if (s.startsWith('create table') || s.startsWith('create index')) return [];
    return [];
  });
  const ds: any = {
    query,
    getRepository: () => ({
      find: async () => patients,
      findOne: async () => null,
      create: (x: any) => x,
      save: async (x: any) => x,
    }),
  };
  return { ds, logs, query };
}

const REAL_TENANT = {
  enabled: true,
  baseUrl: 'http://dhis.local',
  apiVersion: '40',
  authType: 'pat',
  pat: 'test-pat',
  orgUnitId: 'OU_1',
};

describe('R7 DHIS2 MODE + consent gate (I-010/I-011/I-018)', () => {
  it('surfaces MODE=MOCK with reason when no credentials exist', async () => {
    const svc = new Dhis2Service(tenantServiceMock(null));
    const mode = await svc.getMode('t1');
    expect(mode.mode).toBe('MOCK');
    expect(mode.reason).toBeTruthy();
  });

  it('alerts when mock is active in production', async () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const svc = new Dhis2Service(tenantServiceMock(null));
      const mode = await svc.getMode('t1');
      expect(mode.mockAlert).toBe(true);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });

  it('carries mode + honest trigger on every sync-status surface', async () => {
    const svc = new Dhis2Service(tenantServiceMock(null));
    const st: any = await svc.getSyncStatus({} as any, 't1');
    expect(st.mode).toBe('MOCK');
    expect(st.trigger).toMatch(/not real-time/i);
  });

  it('skips consent-denied patients (consentSkipped) and pushes consented ones', async () => {
    const svc = new Dhis2Service(tenantServiceMock(REAL_TENANT));
    // Mock the HTTP client creation path: axios is real here, so stub post.
    (svc as any).createClient = () => ({
      post: jest.fn(async () => ({ data: { response: { importSummaries: [{ reference: 'TEI-1' }] } } })),
      put: jest.fn(async () => ({ data: {} })),
      get: jest.fn(async () => ({ data: { trackedEntityAttributes: [] } })),
    });
    const patients = [
      { id: 'p-consented', patientNumber: 'A1', firstName: 'A', lastName: 'B' },
      { id: 'p-denied', patientNumber: 'A2', firstName: 'C', lastName: 'D' },
    ];
    const { ds } = tenantDbMock(patients, { 'p-consented': 1, 'p-denied': 0 });
    const res: any = await svc.syncPatients(ds, 't1', { userId: 'u1', role: 'doctor' });
    expect(res.consentSkipped).toBe(1);
    expect(res.mode).toBe('REAL');
    expect(`${res.imported + res.updated}`).not.toBe('2');
  });

  it('refuses a single-patient tracker event without consent', async () => {
    const svc = new Dhis2Service(tenantServiceMock(REAL_TENANT));
    const { ds } = tenantDbMock([], {});
    const res: any = await svc.sendEvent(
      { program: 'P1', patientId: 'p-denied' },
      ds,
      't1',
      { userId: 'u1', role: 'doctor' },
    );
    expect(res.status).toBe('ERROR');
    expect(JSON.stringify(res)).toMatch(/consent/i);
  });
});
