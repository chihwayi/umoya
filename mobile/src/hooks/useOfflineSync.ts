import { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { create } from 'zustand';
import { useNetworkStore } from '../stores/useNetworkStore';
import { OfflineQueue } from '../services/offlineQueue';
import { api } from '../services/api';
import { useAuthStore } from '../stores/useAuthStore';

interface OfflineSyncState {
  pendingCount: number;
  /** R1/FX-003: items the server will never accept — shown to the clinician. */
  terminalCount: number;
  terminalItems: Array<{ id: string; label: string; terminalError?: string }>;
  /** R8/O-006: writes refused past the backlog cap — the review queue. */
  overflowCount: number;
  overflowItems: Array<{ id: string; label: string; endpoint: string; bodySummary: string; attemptedAt: number }>;
  isSyncing: boolean;
  refreshCount: () => Promise<void>;
  clearOverflowReview: () => Promise<void>;
  drainQueue: () => Promise<void>;
  setSyncing: (v: boolean) => void;
  setPending: (n: number) => void;
}

const useOfflineSyncStore = create<OfflineSyncState>((set, get) => ({
  pendingCount: 0,
  terminalCount: 0,
  terminalItems: [],
  overflowCount: 0,
  overflowItems: [],
  isSyncing: false,
  setSyncing: (v) => set({ isSyncing: v }),
  setPending: (n) => set({ pendingCount: n }),
  refreshCount: async () => {
    const [all, overflow] = await Promise.all([
      OfflineQueue.loadAll(),
      OfflineQueue.loadOverflow(),
    ]);
    set({
      pendingCount: all.filter((i) => !i.terminal).length,
      terminalCount: all.filter((i) => i.terminal).length,
      terminalItems: all
        .filter((i) => i.terminal)
        .map((i) => ({ id: i.id, label: i.label, terminalError: i.terminalError })),
      overflowCount: overflow.length,
      overflowItems: overflow.map((o) => ({
        id: o.id,
        label: o.label,
        endpoint: o.endpoint,
        bodySummary: o.bodySummary,
        attemptedAt: o.attemptedAt,
      })),
    });
  },
  clearOverflowReview: async () => {
    await OfflineQueue.clearOverflow();
    await get().refreshCount();
  },
  drainQueue: async () => {
    // real logic lives in hook so it can access auth state safely
  },
}));

let listenersAttached = false;
let drainInFlight: Promise<void> | null = null;

export function useOfflineSync() {
  const { isOnline } = useNetworkStore();
  const { jwt } = useAuthStore();
  const pendingCount = useOfflineSyncStore((s) => s.pendingCount);
  const isSyncing = useOfflineSyncStore((s) => s.isSyncing);
  const refreshCount = useOfflineSyncStore((s) => s.refreshCount);
  const setSyncing = useOfflineSyncStore((s) => s.setSyncing);
  const setPending = useOfflineSyncStore((s) => s.setPending);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  const drainQueue = async () => {
    const currentJwt = useAuthStore.getState().jwt;
    const onlineNow = useNetworkStore.getState().isOnline;
    if (!currentJwt) return;
    if (!onlineNow) return;
    if (drainInFlight) return drainInFlight;

    drainInFlight = (async () => {
      // S225: only attempt items whose backoff window has elapsed, replay each
      // with its stable X-Client-Op-Id so the server idempotency layer can
      // dedupe retries after a lost response.
      const queue = await OfflineQueue.loadDue();
      if (queue.length === 0) {
        await refreshCount();
        return;
      }

      setSyncing(true);
      for (const item of queue) {
        const config = { headers: { 'X-Client-Op-Id': item.clientOpId } };
        try {
          if (item.method === 'POST') {
            await api.post(item.endpoint, item.body, config);
          } else if (item.method === 'PATCH') {
            await api.patch(item.endpoint, item.body, config);
          }
          await OfflineQueue.remove(item.id);
        } catch (error: any) {
          if (error?.response) {
            const status = error.response.status;
            const msg = error.response?.data?.message || `HTTP ${status}`;
            if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
              // R1/FX-003: validation-class rejection — this payload will
              // NEVER succeed. Terminal + visible, never retried.
              await OfflineQueue.markTerminal(item.id, msg);
              continue;
            }
            // 5xx/408/429: transient — back it off and keep draining so one
            // poisoned write still never blocks the whole queue.
            await OfflineQueue.markAttempt(item.id, msg);
            continue;
          }
          // No response = still offline; stop and retry on the next trigger.
          break;
        }
      }
      setSyncing(false);
      await refreshCount();
    })().finally(() => {
      drainInFlight = null;
    });

    return drainInFlight;
  };

  // Attach listeners once globally; allow hook to be used in screens too.
  useEffect(() => {
    if (listenersAttached) return;
    listenersAttached = true;

    const unsubQueue = OfflineQueue.subscribe(() => {
      refreshCount();
    });

    const subApp = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (appState.current !== 'active' && next === 'active') {
        drainQueue();
      }
      appState.current = next;
    });

    return () => {
      unsubQueue();
      subApp.remove();
      listenersAttached = false;
    };
  }, [refreshCount]);

  // Drain when network comes back online + keep badge count fresh
  useEffect(() => {
    refreshCount();
    if (isOnline && jwt) {
      drainQueue();
    }
  }, [isOnline, jwt, refreshCount]);

  return {
    pendingCount,
    isSyncing,
    refreshCount,
    overflowCount: useOfflineSyncStore((s) => s.overflowCount),
    overflowItems: useOfflineSyncStore((s) => s.overflowItems),
    clearOverflowReview: useOfflineSyncStore((s) => s.clearOverflowReview),
  };
}

