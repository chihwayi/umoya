// R8 / O-004 + O-007 RED — offline interaction/allergy honesty.
//
// Audit: when interaction checking can't run offline (no cached KB, or a
// stale/expired cache) the UI must say "could not check" — never "none" or
// an implicit all-clear. Fixed by three pieces:
//   1. describeInteractionCheck: abstained (offline/error) vs verified-clear
//      (checked, empty) are DISTINCT states — the old screen conflated both
//      into one "could not be retrieved" message.
//   2. checkAllergyBlock: a stale/expired allergy cache reports UNKNOWN,
//      never a silent clear.
//   3. evaluateOfflineInteractions: the compact on-device KB evaluates
//      locally when the network is down, with uncovered pairs reported as
//      NOT_CHECKED (never clear) and a version handshake guarding staleness.

const mockMemory = new Map<string, string>();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (key: string) => mockMemory.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      mockMemory.set(key, value);
    }),
    removeItem: jest.fn(async (key: string) => {
      mockMemory.delete(key);
    }),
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
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));

jest.mock('expo-crypto', () => ({
  __esModule: true,
  getRandomBytesAsync: jest.fn(async (count: number) => new Uint8Array(count)),
}));

jest.mock('./api', () => ({
  api: {
    get: jest.fn(),
    post: jest.fn(),
  },
  getApiClient: jest.fn(),
}));

import { api } from './api';
import { CdssService, describeInteractionCheck } from './cdss';
import { cacheAllergies, checkAllergyBlock } from './offlineAllergySafety';
import {
  evaluateOfflineInteractions,
  INTERACTION_KB_VERSION as BUNDLED_VERSION,
} from './offlineInteractionCheck';

const mockApi = api as unknown as { get: jest.Mock; post: jest.Mock };

beforeEach(() => {
  mockMemory.clear();
  mockSecureStore.clear();
  jest.clearAllMocks();
});

describe('R8 O-004 describeInteractionCheck tri-state', () => {
  it('abstained (offline/error) reports could-not-check, never clear', () => {
    expect(
      describeInteractionCheck({ interactions: [], confidence: 0, abstained: true }),
    ).toMatchObject({ state: 'could-not-check' });
  });

  it('a checked empty result reports verified clear, not unavailable', () => {
    expect(
      describeInteractionCheck({ interactions: [], confidence: 0.9, abstained: false }),
    ).toMatchObject({ state: 'clear' });
  });

  it('a checked result with hits reports hits', () => {
    expect(
      describeInteractionCheck({
        interactions: [
          {
            drug1: 'rifampicin',
            drug2: 'dolutegravir',
            severity: 'major',
            description: 'x',
            recommendation: 'y',
          },
        ],
        confidence: 0.9,
        abstained: false,
      }),
    ).toMatchObject({ state: 'hits' });
  });
});

describe('R8 O-004 stale allergy cache is unknown, never clear', () => {
  it('missing cache stays fail-closed blocked', async () => {
    await expect(checkAllergyBlock('p-1', 'Amoxicillin')).resolves.toMatchObject({
      verdict: 'blocked',
    });
  });

  it('fresh cache with no match reports clear', async () => {
    await cacheAllergies('p-1', [{ allergen: 'Penicillin', severity: 'high', status: 'active' }]);
    await expect(checkAllergyBlock('p-1', 'Paracetamol')).resolves.toMatchObject({
      verdict: 'clear',
    });
  });

  it('fresh cache with a match reports blocked', async () => {
    await cacheAllergies('p-1', [{ allergen: 'Penicillin', severity: 'high', status: 'active' }]);
    await expect(checkAllergyBlock('p-1', 'Amoxicillin')).resolves.toMatchObject({
      verdict: 'blocked',
    });
  });

  it('expired cache with no match reports unknown, not clear', async () => {
    await cacheAllergies('p-1', [{ allergen: 'Penicillin', severity: 'high', status: 'active' }]);
    // Age the entry past the TTL by rewriting its timestamp.
    const { SecureLocalStorage } = require('./secureLocalStorage');
    const raw = await SecureLocalStorage.getItem('allergies_v1_p-1');
    const entry = JSON.parse(raw);
    entry.at = Date.now() - 25 * 60 * 60 * 1000;
    await SecureLocalStorage.setItem('allergies_v1_p-1', JSON.stringify(entry));
    await expect(checkAllergyBlock('p-1', 'Paracetamol')).resolves.toMatchObject({
      verdict: 'unknown',
    });
  });
});

describe('R8 O-007 on-device compact KB evaluation', () => {
  it('flags a curated contraindicated pair as blocked offline', () => {
    const verdict = evaluateOfflineInteractions(['rifampicin', 'dolutegravir']);
    expect(verdict.blocked).toBe(true);
    expect(verdict.kbVersion).toBe(BUNDLED_VERSION);
    expect(verdict.hits[0]).toMatchObject({ a: 'rifampicin', b: 'dolutegravir' });
  });

  it('reports resolved-but-unlisted pairs as not-checked, never clear', () => {
    // Both resolve to real ingredient keys; the curated KB holds no entry
    // for amoxicillin+paracetamol — this must NOT read as "no interaction".
    const verdict = evaluateOfflineInteractions(['amoxicillin', 'paracetamol']);
    expect(verdict.blocked).toBe(false);
    expect(verdict.notChecked).toBe(true);
    expect(verdict.verifiedClear).toBe(false);
  });

  it('reports unresolvable names as review-required, never clear', () => {
    // Server-identical semantics: an empty name resolves to no ingredient
    // concept (uncoded -> reviewRequired); a non-empty unknown name resolves
    // to itself and lands uncovered (notChecked). Neither is ever clear.
    const empty = evaluateOfflineInteractions(['', 'paracetamol']);
    expect(empty.reviewRequired).toBe(true);
    expect(empty.uncodedMedications).toEqual(['']);
    expect(empty.verifiedClear).toBe(false);
    const unknown = evaluateOfflineInteractions(['mysteryherb-xyz', 'paracetamol']);
    expect(unknown.notChecked).toBe(true);
    expect(unknown.verifiedClear).toBe(false);
  });

  it('only reports verified clear when every pair is covered and clean', () => {
    // Single drug: no pairs at all — nothing uncovered, nothing blocked.
    const verdict = evaluateOfflineInteractions(['paracetamol']);
    expect(verdict).toMatchObject({
      blocked: false,
      notChecked: false,
      reviewRequired: false,
      verifiedClear: true,
    });
  });

  it('brand names resolve through the synonym table before lookup', () => {
    // Coumadin -> warfarin; warfarin+ibuprofen is a curated major pair.
    const verdict = evaluateOfflineInteractions(['Coumadin', 'ibuprofen']);
    expect(verdict.hits.length).toBeGreaterThan(0);
  });
});

describe('R8 O-007 offline fallback + KB version handshake', () => {
  it('online success returns the server result unchanged', async () => {
    mockApi.post.mockResolvedValueOnce({
      data: { interactions: [], confidence: 0.9, abstained: false },
    });
    mockApi.get.mockResolvedValueOnce({ data: { version: BUNDLED_VERSION } });
    const res = await CdssService.checkInteractions(['paracetamol']);
    expect(res.abstained).toBe(false);
    expect(res.offline).not.toBe(true);
  });

  it('offline with a current bundle evaluates locally and says so', async () => {
    mockApi.post.mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });
    const res = await CdssService.checkInteractions(['rifampicin', 'dolutegravir']);
    expect(res.abstained).toBe(false);
    expect(res.offline).toBe(true);
    expect(res.kbVersion).toBe(BUNDLED_VERSION);
    expect(res.interactions.length).toBeGreaterThan(0);
  });

  it('offline with uncovered pairs reports not-checked, never clear', async () => {
    mockApi.post.mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });
    const res = await CdssService.checkInteractions(['amoxicillin', 'paracetamol']);
    expect(res.abstained).toBe(false);
    expect(res.offline).toBe(true);
    expect(res.notChecked).toBe(true);
  });

  it('offline with a stale bundle abstains instead of evaluating old data', async () => {
    const { SecureLocalStorage } = require('./secureLocalStorage');
    await SecureLocalStorage.setItem(
      'interaction_kb_server',
      JSON.stringify({ version: 'r9-future', at: Date.now() }),
    );
    mockApi.post.mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });
    const res = await CdssService.checkInteractions(['rifampicin', 'dolutegravir']);
    expect(res.abstained).toBe(true);
    expect(res.offline).not.toBe(true);
  });
});
