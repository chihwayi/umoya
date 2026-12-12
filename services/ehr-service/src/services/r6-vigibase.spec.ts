/**
 * R6 / FX-020 (RES-006) red→green: honest adverse-event register.
 * The audit found export-vigibase returns raw JSON rows while setting
 * vigibase_exported=true — a false submission claim for data never sent
 * anywhere. Default R6 path: relabel as a manual-VigiFlow-entry register
 * and STOP setting the flag. Real E2B(R3) needs UMC/VigiFlow credentials
 * this repo does not have (recorded in DECISIONS_NEEDED.md).
 *
 * Red: exportVigibase marks rows exported and claims E2B format.
 */
import { ResearchController } from '../controllers/research.controller';

const ROWS = () => ([
  { id: 'a1', patient_id: 'p1', suspect_drug: 'DTG', event_description: 'rash', vigibase_exported: false },
]);

function db() {
  const seen: string[] = [];
  return {
    seen,
    async query(sql: string, _p?: any[]) {
      seen.push(sql);
      if (/^SELECT/i.test(sql)) return ROWS();
      return [];
    },
  };
}

const ctl = () => new ResearchController(
  undefined as any, undefined as any, undefined as any,
  undefined as any, undefined as any, undefined as any,
);

describe('R6 RES-006 honest adverse-event register (red→green)', () => {
  it('export-vigibase does NOT mark rows submitted and says manual entry is required', async () => {
    const d: any = db();
    const res: any = await ctl().exportVigibase({ tenantDb: d });
    expect(d.seen.some((s: string) => /SET vigibase_exported = true/i.test(s))).toBe(false);
    expect(res.vigibase_submitted).toBe(false);
    expect(JSON.stringify(res).toLowerCase()).toContain('manual');
    expect(res.records).toHaveLength(1);
  });

  it('empty register reports zero pending without touching the flag', async () => {
    const d: any = { seen: [] as string[], async query() { return []; } };
    const res: any = await ctl().exportVigibase({ tenantDb: d });
    expect(res.vigibase_submitted).toBe(false);
    expect(d.seen.some((s: string) => /UPDATE/i.test(s))).toBe(false);
  });
});
