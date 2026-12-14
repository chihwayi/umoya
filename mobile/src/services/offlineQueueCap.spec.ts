// R8 / O-006 RED — backlog caps with visible overflow + review queue.
//
// Audit: the offline write queue is unbounded ("items are never dropped") —
// once the backing store fills, writes fail opaquely. Fixed: a hard cap on
// queued writes; anything past the cap lands in a bounded, clinician-visible
// overflow review queue (endpoint + label + body summary for re-entry)
// instead of vanishing, with an eviction counter when even the review queue
// fills. Callers learn accepted:false so the UI says "storage full — noted
// for review" instead of "saved offline".

const mockMemory = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockMemory.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockMemory.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => mockMemory.delete(key)),
    getAllKeys: jest.fn(async () => Array.from(mockMemory.keys())),
    multiRemove: jest.fn(async (keys: string[]) => {
      keys.forEach((key) => mockMemory.delete(key));
    }),
  },
}));

const mockSecureStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  __esModule: true,
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => mockSecureStore.delete(key)),
}));

jest.mock('expo-crypto', () => ({
  __esModule: true,
  getRandomBytesAsync: jest.fn(async (count: number) => new Uint8Array(count)),
}));

import { OfflineQueue } from './offlineQueue';

const baseItem = {
  endpoint: '/vitals',
  method: 'POST' as const,
  body: { heartRate: 88 },
  label: 'Vitals for Kaylee',
};

beforeEach(async () => {
  mockMemory.clear();
  mockSecureStore.clear();
  OfflineQueue.setCaps({ maxItems: 3, overflowCap: 2 });
});

afterEach(() => {
  OfflineQueue.setCaps({ maxItems: 500, overflowCap: 100 });
});

describe('R8 O-006 backlog cap + overflow review queue', () => {
  it('accepts writes under the cap', async () => {
    const r1 = await OfflineQueue.enqueue(baseItem);
    const r2 = await OfflineQueue.enqueue({ ...baseItem, label: 'second' });
    expect(r1).toMatchObject({ accepted: true });
    expect(r2).toMatchObject({ accepted: true });
    expect(await OfflineQueue.count()).toBe(2);
    expect(await OfflineQueue.countOverflow()).toBe(0);
  });

  it('refuses writes past the cap and records them for review', async () => {
    await OfflineQueue.enqueue(baseItem);
    await OfflineQueue.enqueue({ ...baseItem, label: 'two' });
    await OfflineQueue.enqueue({ ...baseItem, label: 'three' });
    const refused = await OfflineQueue.enqueue({
      ...baseItem,
      label: 'Vitals for overflow patient',
      body: { heartRate: 120, patientId: 'p-9' },
    });
    expect(refused.accepted).toBe(false);
    expect(typeof refused.overflowId).toBe('string');
    // The queue itself never grows past the cap.
    expect(await OfflineQueue.count()).toBe(3);
    // The refused write is visible in the review queue with enough detail
    // to re-enter it — not silently dropped.
    const overflow = await OfflineQueue.loadOverflow();
    expect(overflow).toHaveLength(1);
    expect(overflow[0]).toMatchObject({
      id: refused.overflowId,
      endpoint: '/vitals',
      label: 'Vitals for overflow patient',
    });
    expect(overflow[0].bodySummary).toContain('p-9');
  });

  it('bounds the review queue and counts evictions', async () => {
    for (let i = 0; i < 3; i++) {
      await OfflineQueue.enqueue({ ...baseItem, label: `fill-${i}` });
    }
    // overflowCap is 2: three refusals, oldest review record evicted.
    await OfflineQueue.enqueue({ ...baseItem, label: 'lost-1' });
    await OfflineQueue.enqueue({ ...baseItem, label: 'lost-2' });
    await OfflineQueue.enqueue({ ...baseItem, label: 'lost-3' });
    const overflow = await OfflineQueue.loadOverflow();
    expect(overflow).toHaveLength(2);
    expect(overflow.map((o) => o.label)).toEqual(['lost-2', 'lost-3']);
    expect(await OfflineQueue.countEvictedOverflow()).toBe(1);
  });

  it('clearing the review queue resets overflow state', async () => {
    for (let i = 0; i < 4; i++) {
      await OfflineQueue.enqueue({ ...baseItem, label: `fill-${i}` });
    }
    expect(await OfflineQueue.countOverflow()).toBe(1);
    await OfflineQueue.clearOverflow();
    expect(await OfflineQueue.countOverflow()).toBe(0);
    expect(await OfflineQueue.loadOverflow()).toEqual([]);
  });
});
