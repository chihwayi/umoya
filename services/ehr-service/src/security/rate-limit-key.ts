import { Injectable, Optional } from '@nestjs/common';

// R8 / REL-001 + REL-002 — ONE rate-limiter keying strategy.
//
// The old code keyed on `req.ip` with `trust proxy 1`, which resolves to
// the leftmost X-Forwarded-For entry — an arbitrary, attacker-controlled
// string. Rotating that header minted a fresh rate-limit bucket per
// request (audit relRotate). Rules now:
//   1. Authenticated requests key on `user:{tenant}:{userId}` — headers
//      are irrelevant once a session exists.
//   2. Anonymous requests key on a validated client IP. X-Forwarded-For
//      is honoured ONLY when the socket peer is a configured, known
//      proxy (TRUSTED_PROXY_IPS) AND the chain is long enough for the
//      configured hop count (TRUSTED_PROXY_HOPS, default 1): the client
//      is chain[len - hops], the entry our edge vouched for. Anything
//      else — untrusted peer, short chain, garbage — falls back to the
//      socket peer. Default (no env set): XFF is ignored entirely, so a
//      rotated header can never mint buckets.
//   3. Login is additionally throttled per account (tenant + normalized
//      email) via LoginThrottleService, independent of IP entirely.
function isValidIp(value: string): boolean {
  const v4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value);
  const v6 = /^[0-9a-fA-F:]+$/.test(value) && value.includes(':');
  return v4 || v6;
}

function readHops(): number {
  const raw = String(process.env.TRUSTED_PROXY_HOPS ?? '1').trim();
  const n = Number.parseInt(raw, 10);
  // Fail closed on garbage config: fall back to 1, never to 0 (blind trust).
  if (!Number.isSafeInteger(n) || n < 1 || n > 16) return 1;
  return n;
}

/** Configured trusted proxy hop count (TRUSTED_PROXY_HOPS, default 1). */
export function trustedProxyHops(): number {
  return readHops();
}

function trustedProxies(): Set<string> {
  const raw = String(process.env.TRUSTED_PROXY_IPS ?? '').trim();
  if (!raw) return new Set();
  return new Set(
    raw.split(',').map((s) => s.trim().replace(/^\[|\]$/g, '')).filter((s) => s.length > 0),
  );
}

function socketPeer(req: any): string {
  return String(req?.socket?.remoteAddress || req?.ip || 'unknown');
}

/**
 * Validated client IP for anonymous rate limiting. XFF is honoured only
 * from a known proxy peer; the client is the entry the edge vouched for
 * (chain[len - hops]). Every other case returns the socket peer, so a
 * rotated header can never change the bucket.
 */
export function extractClientIp(req: any): string {
  const peer = socketPeer(req);
  if (!trustedProxies().has(peer)) return peer;
  const hops = readHops();
  const raw = req?.headers?.['x-forwarded-for'];
  const first = Array.isArray(raw) ? raw[0] : String(raw || '');
  const chain = first
    .split(',')
    .map((s) => s.trim().replace(/^\[|\]$/g, ''))
    .filter((s) => s.length > 0 && isValidIp(s));
  if (chain.length >= hops + 1) {
    return chain[chain.length - hops];
  }
  return peer;
}

/** Bucket key: authenticated user/tenant, else validated client IP. */
export function rateLimitKey(req: any): string {
  const user = req?.user;
  const userId = user?.sub || user?.id || user?.userId;
  if (userId) {
    const tenant = user?.tenantId || req?.tenantId || 'global';
    return `user:${tenant}:${userId}`;
  }
  return `ip:${extractClientIp(req)}`;
}

/** Normalized per-account login key: tenant + lowercased trimmed email. */
export function loginAccountKey(tenantId: string, email: string): string {
  return `login:${tenantId || 'global'}:${String(email || '').trim().toLowerCase()}`;
}

// ─── Per-account login throttle (REL-002: IP-independent) ───────────────

const MAX_LOGIN_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

/** In-memory per-account failure counters. Single-process; the express
 * limiters share the same property, so multi-instance deployments must
 * front with a shared store or WAF — recorded as residual risk. */
@Injectable()
export class LoginThrottleService {
  private failures = new Map<string, { count: number; lockedUntil: number }>();

  // @Optional(): a bare `() => number` constructor param has no matching
  // DI provider — Nest's injector resolves its emitted type to `Function`
  // and throws "can't resolve dependencies" on boot instead of falling
  // through to the default. @Optional() makes Nest pass `undefined` when
  // nothing is bound, which is exactly when the default value applies.
  constructor(@Optional() private readonly now: () => number = Date.now) {}

  /** Throws 429-shaped error when the account is locked; otherwise void. */
  checkAllowed(tenantId: string, email: string): void {
    const key = loginAccountKey(tenantId, email);
    const entry = this.failures.get(key);
    if (entry && entry.lockedUntil > this.now()) {
      const err: any = new Error('Too many failed login attempts — account temporarily locked');
      err.status = 429;
      throw err;
    }
    if (entry && entry.lockedUntil <= this.now() && entry.count >= MAX_LOGIN_FAILURES) {
      this.failures.delete(key);
    }
  }

  recordFailure(tenantId: string, email: string): void {
    const key = loginAccountKey(tenantId, email);
    const entry = this.failures.get(key) || { count: 0, lockedUntil: 0 };
    entry.count += 1;
    if (entry.count >= MAX_LOGIN_FAILURES) {
      entry.lockedUntil = this.now() + LOGIN_LOCKOUT_MS;
    }
    this.failures.set(key, entry);
  }

  recordSuccess(tenantId: string, email: string): void {
    this.failures.delete(loginAccountKey(tenantId, email));
  }
}
