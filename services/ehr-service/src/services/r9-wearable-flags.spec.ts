// R9 / P-008 RED — wearable critical flagging: reason + allowlist.
//
// Audit: any reading type could silently trigger an alert with no stated
// reason. Fixed: (a) an explicit CRITICAL_READING_TYPES allowlist — only
// listed types can ever yield a 'Critical ...' reason; (b) unknown reading
// types are rejected at ingest (400, nothing stored); (c) non-numeric
// values are flagged invalid with a stated reason (never a silent pass),
// reported in the response's rejected list instead of vanishing.
import { flagReading, CRITICAL_READING_TYPES, isKnownReadingType } from '../constants/wearable-ranges';
import { WearableSyncService } from './wearable-sync.service';

describe('R9 P-008 critical-flag allowlist', () => {
  it('only allowlisted types can trigger a critical flag', () => {
    expect([...CRITICAL_READING_TYPES].sort()).toEqual(
      ['bp_diastolic', 'bp_systolic', 'glucose', 'heart_rate', 'spo2'].sort(),
    );
    expect(CRITICAL_READING_TYPES).not.toContain('weight');
  });

  it('critical lows/highs carry a stated Critical reason', () => {
    expect(flagReading('spo2', 80)).toMatchObject({ flagged: true });
    expect(flagReading('spo2', 80).reason ?? '').toMatch(/^Critical/);
    expect(flagReading('heart_rate', 200).reason ?? '').toMatch(/^Critical/);
  });

  it('unknown reading types never flag (no silent alert, no stated reason needed)', () => {
    expect(flagReading('steps' as any, 50000)).toEqual({ flagged: false });
    expect(isKnownReadingType('steps')).toBe(false);
    expect(isKnownReadingType('heart_rate')).toBe(true);
  });

  it('non-numeric values are flagged invalid, never silently passed', () => {
    const r = flagReading('spo2', NaN);
    expect(r.flagged).toBe(true);
    expect(r.reason ?? '').toMatch(/Invalid/);
    expect(r.reason ?? '').not.toMatch(/^Critical/);
  });
});

function mockDb() {
  const inserted: any[] = [];
  const query = jest.fn(async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').toLowerCase();
    if (s.startsWith('insert into wearable_readings')) {
      inserted.push(params);
      return [{ id: `r-${inserted.length}` }];
    }
    if (s.startsWith('select is_flagged')) return [];
    if (s.startsWith('select id from wearable_trend_alerts')) return [];
    return [];
  });
  return { db: { query } as any, inserted, query };
}

describe('R9 P-008 ingest enforcement', () => {
  it('rejects unknown reading types with 400 and stores nothing', async () => {
    const { db, inserted } = mockDb();
    await expect(
      new WearableSyncService().ingestReadings(db, 'p-1', [
        { readingType: 'steps' as any, value: 5000, unit: 'count', recordedAt: new Date().toISOString() },
      ]),
    ).rejects.toMatchObject({ status: 400 });
    expect(inserted).toHaveLength(0);
  });

  it('rejects non-numeric values explicitly and still stores valid readings', async () => {
    const { db, inserted } = mockDb();
    const res = await new WearableSyncService().ingestReadings(db, 'p-1', [
      { readingType: 'spo2', value: NaN, unit: '%', recordedAt: new Date().toISOString() },
      { readingType: 'heart_rate', value: 72, unit: 'bpm', recordedAt: new Date().toISOString() },
    ]);
    expect(res.inserted).toBe(1);
    expect(res.rejected.length).toBe(1);
    expect(res.rejected[0]).toMatch(/Invalid/);
    expect(inserted).toHaveLength(1);
  });

  it('critical readings are stored flagged with the stated reason', async () => {
    const { db, inserted } = mockDb();
    const res = await new WearableSyncService().ingestReadings(db, 'p-1', [
      { readingType: 'spo2', value: 80, unit: '%', recordedAt: new Date().toISOString() },
    ]);
    expect(res.flagged).toBe(1);
    // params: patient, device, type, value, unit, recordedAt, flagged, reason, raw
    expect(inserted[0][6]).toBe(true);
    expect(String(inserted[0][7])).toMatch(/^Critical/);
  });
});
