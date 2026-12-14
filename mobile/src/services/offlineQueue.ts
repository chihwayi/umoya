import { SecureLocalStorage } from './secureLocalStorage';

const QUEUE_KEY = 'offline_write_queue';
const OVERFLOW_KEY = 'offline_write_overflow';
const OVERFLOW_EVICTED_KEY = 'offline_write_overflow_evicted';

/**
 * R8 / O-006 — backlog caps. The queue was unbounded ("items are never
 * dropped"), so a full backing store failed opaquely. Defaults: 500 queued
 * writes (a full ward shift of vitals/tasks/questionnaires with headroom)
 * and a 100-record overflow review log. Both tunable via setCaps (per-device
 * policy); invalid values throw rather than silently installing a zero cap.
 */
let maxQueueItems = 500;
let maxOverflowRecords = 100;

/** Backoff: 30s, 1m, 2m, 4m … capped at 30m. Items are never dropped. */
const BASE_BACKOFF_MS = 30 * 1000;
const MAX_BACKOFF_MS = 30 * 60 * 1000;

export type HttpMethod = 'POST' | 'PATCH';

export interface EnqueueResult {
  accepted: boolean;
  /** Present when the write was refused past the cap — its review record id. */
  overflowId?: string;
}

/**
 * R8 / O-006 — a write refused past the backlog cap. The full body cannot be
 * kept (that IS the cap), but endpoint + label + a body summary stay in a
 * bounded, clinician-visible review queue so the write can be re-entered —
 * never silently dropped. Summaries may carry PHI; the store is encrypted
 * (SecureLocalStorage) like the queue itself.
 */
export interface OverflowRecord {
  id: string;
  endpoint: string;
  method: HttpMethod;
  label: string;
  bodySummary: string;
  attemptedAt: number;
}

export interface QueuedWrite {
  id: string;
  /** S225: stable idempotency key sent as X-Client-Op-Id on every replay. */
  clientOpId: string;
  endpoint: string;
  method: HttpMethod;
  body: unknown;
  queuedAt: number;
  label: string;
  /** S225 retry metadata — a failing item backs off instead of blocking the queue. */
  attempts: number;
  lastError?: string;
  nextAttemptAt: number;
  /**
   * R1/FX-003: terminal item — the server will never accept this payload
   * (validation-class rejection). Excluded from drain rotation and shown to
   * the clinician instead of retried forever.
   */
  terminal?: boolean;
  terminalError?: string;
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/** RFC4122-shaped v4 id without a crypto dependency — uniqueness, not secrecy. */
function uuidLike(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

type QueueListener = () => void;
const listeners = new Set<QueueListener>();

function notify() {
  for (const l of listeners) l();
}

// S225: serialize all read-modify-write mutations — concurrent enqueues from
// different screens previously raced on the single AsyncStorage key and could
// silently drop writes.
let mutationChain: Promise<unknown> = Promise.resolve();
function withQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = mutationChain.then(fn, fn);
  mutationChain = next.catch(() => undefined);
  return next;
}

function upgrade(item: any): QueuedWrite {
  // Items queued by the pre-S225 client lack the idempotency/retry fields.
  return {
    clientOpId: item.clientOpId ?? uuidLike(),
    attempts: item.attempts ?? 0,
    nextAttemptAt: item.nextAttemptAt ?? 0,
    ...item,
  };
}

async function readQueue(): Promise<QueuedWrite[]> {
  try {
    const raw = await SecureLocalStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as any[]).map(upgrade) : [];
  } catch {
    return [];
  }
}

async function writeQueue(queue: QueuedWrite[]): Promise<void> {
  await SecureLocalStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
}

function summarizeBody(body: unknown): string {
  try {
    const json = JSON.stringify(body ?? null);
    return json.length > 500 ? json.slice(0, 500) + '…' : json;
  } catch {
    return '[unserializable body]';
  }
}

async function readOverflow(): Promise<OverflowRecord[]> {
  try {
    const raw = await SecureLocalStorage.getItem(OVERFLOW_KEY);
    return raw ? (JSON.parse(raw) as OverflowRecord[]) : [];
  } catch {
    return [];
  }
}

async function readEvictedCount(): Promise<number> {
  try {
    const raw = await SecureLocalStorage.getItem(OVERFLOW_EVICTED_KEY);
    const n = raw ? Number(JSON.parse(raw)) : 0;
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

export const OfflineQueue = {
  subscribe(listener: QueueListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  async loadAll(): Promise<QueuedWrite[]> {
    return readQueue();
  },

  /** Items whose backoff window has elapsed (what a drain should attempt now). Terminal items are excluded. */
  async loadDue(now = Date.now()): Promise<QueuedWrite[]> {
    const queue = await readQueue();
    return queue.filter((item) => !item.terminal && (item.nextAttemptAt ?? 0) <= now);
  },

  /** R1/FX-003: mark an item terminal — visible to the clinician, never retried. */
  async markTerminal(id: string, error: string, now = Date.now()): Promise<void> {
    await withQueueLock(async () => {
      const queue = await readQueue();
      const item = queue.find((entry) => entry.id === id);
      if (!item) return;
      item.attempts = (item.attempts ?? 0) + 1;
      item.terminal = true;
      item.terminalError = String(error).slice(0, 300);
      item.nextAttemptAt = Number.POSITIVE_INFINITY;
      await writeQueue(queue);
    });
    notify();
  },

  /** Items the server will never accept — the clinician-visible failure list. */
  async loadTerminal(): Promise<QueuedWrite[]> {
    return (await readQueue()).filter((item) => item.terminal);
  },

  async countTerminal(): Promise<number> {
    return (await readQueue()).filter((item) => item.terminal).length;
  },

  /**
   * R8 / O-006: tune the backlog caps (per-device policy). Both must be
   * integers >= 1 — anything else throws rather than installing a cap that
   * silently refuses everything (0) or is unbounded again (Infinity).
   */
  setCaps(caps: { maxItems?: number; overflowCap?: number }): void {
    const { maxItems, overflowCap } = caps;
    if (maxItems !== undefined) {
      if (!Number.isInteger(maxItems) || maxItems < 1) {
        throw new Error('OfflineQueue.setCaps: maxItems must be an integer >= 1');
      }
      maxQueueItems = maxItems;
    }
    if (overflowCap !== undefined) {
      if (!Number.isInteger(overflowCap) || overflowCap < 1) {
        throw new Error('OfflineQueue.setCaps: overflowCap must be an integer >= 1');
      }
      maxOverflowRecords = overflowCap;
    }
  },

  async enqueue(
    item: Omit<QueuedWrite, 'id' | 'queuedAt' | 'clientOpId' | 'attempts' | 'nextAttemptAt'>,
  ): Promise<EnqueueResult> {
    const result = await withQueueLock(async (): Promise<EnqueueResult> => {
      const queue = await readQueue();
      // R8 / O-006: past the cap the write is REFUSED — but its metadata
      // lands in the bounded overflow review queue, never vanishes.
      if (queue.length >= maxQueueItems) {
        const record: OverflowRecord = {
          id: randomId(),
          endpoint: item.endpoint,
          method: item.method,
          label: item.label,
          bodySummary: summarizeBody(item.body),
          attemptedAt: Date.now(),
        };
        const overflow = await readOverflow();
        overflow.push(record);
        let evicted = await readEvictedCount();
        while (overflow.length > maxOverflowRecords) {
          overflow.shift();
          evicted += 1;
        }
        await SecureLocalStorage.setItem(OVERFLOW_KEY, JSON.stringify(overflow));
        await SecureLocalStorage.setItem(OVERFLOW_EVICTED_KEY, JSON.stringify(evicted));
        return { accepted: false, overflowId: record.id };
      }
      queue.push({
        ...item,
        id: randomId(),
        clientOpId: uuidLike(),
        queuedAt: Date.now(),
        attempts: 0,
        nextAttemptAt: 0,
      });
      await writeQueue(queue);
      return { accepted: true };
    });
    notify();
    return result;
  },

  /** R8 / O-006: overflow review queue — writes refused past the cap. */
  async loadOverflow(): Promise<OverflowRecord[]> {
    return readOverflow();
  },

  async countOverflow(): Promise<number> {
    return (await readOverflow()).length;
  },

  /** R8 / O-006: review records lost when even the review queue filled. */
  async countEvictedOverflow(): Promise<number> {
    return readEvictedCount();
  },

  async clearOverflow(): Promise<void> {
    await withQueueLock(async () => {
      await SecureLocalStorage.removeItem(OVERFLOW_KEY);
      await SecureLocalStorage.removeItem(OVERFLOW_EVICTED_KEY);
    });
    notify();
  },

  /** Record a failed replay: bump attempts and push the next attempt out. */
  async markAttempt(id: string, error?: string, now = Date.now()): Promise<void> {
    await withQueueLock(async () => {
      const queue = await readQueue();
      const item = queue.find((entry) => entry.id === id);
      if (!item) return;
      item.attempts = (item.attempts ?? 0) + 1;
      item.lastError = error ? String(error).slice(0, 300) : item.lastError;
      const backoff = Math.min(BASE_BACKOFF_MS * 2 ** Math.min(item.attempts - 1, 10), MAX_BACKOFF_MS);
      item.nextAttemptAt = now + backoff;
      await writeQueue(queue);
    });
    notify();
  },

  async remove(id: string): Promise<void> {
    await withQueueLock(async () => {
      const queue = await readQueue();
      await writeQueue(queue.filter((item) => item.id !== id));
    });
    notify();
  },

  async clearAll(): Promise<void> {
    await withQueueLock(async () => {
      await SecureLocalStorage.removeItem(QUEUE_KEY);
    });
    notify();
  },

  async count(): Promise<number> {
    const queue = await readQueue();
    return queue.length;
  },
};
