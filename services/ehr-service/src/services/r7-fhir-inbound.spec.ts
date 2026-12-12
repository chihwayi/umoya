// R7 / I-004 RED — FHIR inbound idempotent upsert + honest per-resource status.
//
// Audit reproductions pinned here (sprintC_inbound):
// - duplicate resubmission is stored AGAIN (ON CONFLICT DO NOTHING with
//   no unique constraint never fires; conflict always false);
// - no-subject resources are SKIPPED yet counted as imported;
// - failed inserts ('HIGH' flag path) are counted as imported;
// - new MedicationRequests are DROPPED yet counted;
// - SNOMED conditions are systematically mislabeled ICD10;
// - a blanket "imported" count regardless of outcome.
import { FhirInboundService } from './fhir-inbound.service';

function mockTenantDb() {
  const keys = new Set<string>();
  const problems: any[] = [];
  const prescriptions: any[] = [];
  const vitals: any[] = [];
  const state = {
    keys,
    problems,
    prescriptions,
    vitals,
    failVitals: false,
  };
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').toLowerCase();
    if (s.includes('insert into fhir_inbound_keys')) {
      const key = `${params[0]}|${params[1]}|${params[2]}`;
      if (keys.has(key)) return [];
      keys.add(key);
      return [{ id: 'key-1' }];
    }
    if (s.includes('insert into vitals')) {
      if (state.failVitals) throw new Error('invalid flag HIGH');
      vitals.push({ id: 'v-1', value: String(params[1]) });
      return [];
    }
    if (s.includes('from problems')) return problems;
    if (s.includes('insert into problems')) {
      problems.push(params);
      return [];
    }
    if (s.includes('from prescriptions')) return prescriptions;
    if (s.includes('insert into prescriptions')) {
      prescriptions.push(params);
      return [{ id: 'rx-new' }];
    }
    if (s.includes('from vitals')) return vitals;
    return [];
  });
  const savedLogs: any[] = [];
  const ds: any = {
    query,
    getRepository: () => ({
      create: (x: any) => ({ ...x, id: 'log-1' }),
      save: async (x: any) => {
        savedLogs.push(x);
        return x;
      },
      update: async () => undefined,
      find: async () => [],
    }),
  };
  return { ds, state, savedLogs, query };
}

const tenantService = (ds: any) =>
  ({ getTenantDatabase: async () => ds }) as any;

const obs = (id: string, extra: any = {}) => ({
  resourceType: 'Observation',
  id,
  status: 'final',
  code: { coding: [{ system: 'http://loinc.org', code: '8480-6' }] },
  subject: { reference: 'Patient/p-1' },
  performer: [{ reference: 'Practitioner/doc-1' }],
  effectiveDateTime: '2026-01-05T10:00:00Z',
  valueQuantity: { value: 120, unit: 'mmHg' },
  ...extra,
});

describe('R7 I-004 inbound upsert + honest status', () => {
  it('resubmission does NOT duplicate: second ingest skips as duplicate', async () => {
    const { ds } = mockTenantDb();
    const svc = new FhirInboundService(tenantService(ds));
    const bundle: any = { resourceType: 'Bundle', id: 'b-1', entry: [{ resource: obs('o-1') }] };
    const first = await svc.ingestBundle('t', bundle, 'src');
    expect(first.created).toBe(1);
    const second = await svc.ingestBundle('t', bundle, 'src');
    expect(second.created).toBe(0);
    expect(second.results[0].status).toBe('skipped');
    expect(second.results[0].reason).toMatch(/duplicate/i);
  });

  it('reports per-resource created/updated/skipped/failed, never blanket imported', async () => {
    const { ds } = mockTenantDb();
    const svc = new FhirInboundService(tenantService(ds));
    const bundle: any = {
      resourceType: 'Bundle',
      id: 'b-2',
      entry: [
        { resource: obs('o-2') },
        // no subject -> skipped, must NOT count as imported
        { resource: { ...obs('o-3'), subject: undefined } },
        // valid new prescription -> created (not dropped)
        {
          resource: {
            resourceType: 'MedicationRequest',
            id: 'm-1',
            status: 'active',
            intent: 'order',
            medicationCodeableConcept: { text: 'Amoxicillin' },
            subject: { reference: 'Patient/p-1' },
            requester: { reference: 'Practitioner/doc-1' },
            dosageInstruction: [{ text: '500mg twice daily' }],
          },
        },
        // unsupported type -> skipped, not imported
        { resource: { resourceType: 'Appointment', id: 'a-1' } },
      ],
    };
    const res = await svc.ingestBundle('t', bundle, 'src');
    const byType = Object.fromEntries(res.results.map((r: any) => [r.resourceType + ':' + (r.sourceId || ''), r.status]));
    expect(byType['Observation:o-2']).toBe('created');
    expect(byType['Observation:o-3']).toBe('skipped');
    expect(byType['MedicationRequest:m-1']).toBe('created');
    expect(byType['Appointment:a-1']).toBe('skipped');
    expect(res.created).toBe(2);
    expect(res.skipped).toBe(2);
    expect(res.failed).toBe(0);
  });

  it('marks insert failures as failed (never as imported)', async () => {
    const { ds, state } = mockTenantDb();
    state.failVitals = true;
    const svc = new FhirInboundService(tenantService(ds));
    const res = await svc.ingestBundle(
      't',
      { resourceType: 'Bundle', id: 'b-3', entry: [{ resource: obs('o-9') }] } as any,
      'src',
    );
    expect(res.failed).toBe(1);
    expect(res.created).toBe(0);
    expect(res.results[0].status).toBe('failed');
  });

  it('flags conflicting values instead of silently overwriting', async () => {
    const { ds, state } = mockTenantDb();
    (state as any).vitals = [];
    const svc = new FhirInboundService(tenantService(ds));
    await svc.ingestBundle(
      't',
      { resourceType: 'Bundle', id: 'b-4', entry: [{ resource: obs('o-4') }] } as any,
      'src',
    );
    // Same natural key (patient+code+date), different value, new source id.
    const res = await svc.ingestBundle(
      't',
      {
        resourceType: 'Bundle',
        id: 'b-5',
        entry: [{ resource: obs('o-5', { valueQuantity: { value: 180, unit: 'mmHg' } }) }],
      } as any,
      'src',
    );
    expect(res.results[0].status).toBe('conflict');
    expect(res.created).toBe(0);
  });

  it('passes the real code system through (SNOMED stays SNOMED)', async () => {
    const { ds, state } = mockTenantDb();
    const svc = new FhirInboundService(tenantService(ds));
    await svc.ingestBundle(
      't',
      {
        resourceType: 'Bundle',
        id: 'b-6',
        entry: [
          {
            resource: {
              resourceType: 'Condition',
              id: 'c-1',
              clinicalStatus: { coding: [{ code: 'active' }] },
              code: {
                coding: [{ system: 'http://snomed.info/sct', code: '38341003', display: 'Hypertension' }],
                text: 'Hypertension',
              },
              subject: { reference: 'Patient/p-1' },
            },
          },
        ],
      } as any,
      'src',
    );
    expect(state.problems.length).toBe(1);
    expect(state.problems[0][3]).toBe('SNOMED_CT');
  });
});
