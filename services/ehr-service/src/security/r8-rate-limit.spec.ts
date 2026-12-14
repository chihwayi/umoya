// R8 / REL-001 + REL-002 RED — one rate-limiter keying strategy.
//
// Audit: the login throttle keys on `req.ip`, and with `trust proxy 1`
// that resolves to the leftmost X-Forwarded-For entry — fully attacker
// controlled. Rotating XFF gives a fresh bucket every request
// (relRotate). Fixed keying:
//   - authenticated requests: `user:{tenant}:{userId}` (XFF irrelevant);
//   - anonymous requests: XFF honoured ONLY from a configured known proxy
//     (TRUSTED_PROXY_IPS) with a configured hop count (TRUSTED_PROXY_HOPS)
//     — otherwise the socket peer, so rotation can never mint buckets;
//   - login additionally throttled per account (tenant + normalized
//     email), independent of IP, so header rotation cannot bypass it.
import {
  extractClientIp,
  rateLimitKey,
  trustedProxyHops,
  LoginThrottleService,
} from '../security/rate-limit-key';
import { AuthService } from '../services/auth.service';

function req(headers: Record<string, string> = {}, socketIp = '10.0.0.7', user?: any) {
  return { headers, socket: { remoteAddress: socketIp }, user } as any;
}

const PROXY_ENV = { TRUSTED_PROXY_HOPS: '1', TRUSTED_PROXY_IPS: '10.0.0.7' };

function setEnv(vars: Record<string, string>) {
  for (const [k, v] of Object.entries(vars)) process.env[k] = v;
}
function clearEnv() {
  delete process.env.TRUSTED_PROXY_HOPS;
  delete process.env.TRUSTED_PROXY_IPS;
}

describe('R8 REL-001/REL-002 keying strategy', () => {
  it('ignores a rotated X-Forwarded-For for anonymous requests (REL-002)', () => {
    setEnv(PROXY_ENV);
    try {
      const a = extractClientIp(req({ 'x-forwarded-for': '1.2.3.4, 10.0.0.7' }));
      const b = extractClientIp(req({ 'x-forwarded-for': '9.9.9.9, 10.0.0.7' }));
      // Both resolve to the entry our known proxy vouched for, not the
      // attacker-controlled leftmost entry.
      expect(a).toBe('10.0.0.7');
      expect(b).toBe('10.0.0.7');
      expect(a).toBe(b);
    } finally {
      clearEnv();
    }
  });

  it('ignores XFF entirely from an untrusted socket peer', () => {
    setEnv(PROXY_ENV);
    try {
      // Attacker connects directly (socket 198.51.100.9, not our proxy).
      const ip = extractClientIp(
        req({ 'x-forwarded-for': '1.2.3.4, 10.0.0.7' }, '198.51.100.9'),
      );
      expect(ip).toBe('198.51.100.9');
    } finally {
      clearEnv();
    }
  });

  it('keys authenticated requests by user+tenant, never by header', () => {
    const user = { sub: 'u-1', tenantId: 't-9' };
    const a = rateLimitKey(req({ 'x-forwarded-for': '1.2.3.4' }, '10.0.0.7', user));
    const b = rateLimitKey(req({ 'x-forwarded-for': '5.6.7.8' }, '10.0.0.7', user));
    expect(a).toBe('user:t-9:u-1');
    expect(a).toBe(b);
  });

  it('falls back to the socket peer when the chain is shorter than the trusted hops', () => {
    setEnv({ TRUSTED_PROXY_HOPS: '2', TRUSTED_PROXY_IPS: '203.0.113.9' });
    try {
      expect(extractClientIp(req({}, '203.0.113.9'))).toBe('203.0.113.9');
    } finally {
      clearEnv();
    }
  });

  it('rejects garbage hop config fail-closed (defaults to 1)', () => {
    setEnv({ TRUSTED_PROXY_HOPS: 'banana', TRUSTED_PROXY_IPS: '10.0.0.7' });
    try {
      expect(trustedProxyHops()).toBe(1);
      expect(extractClientIp(req({ 'x-forwarded-for': '1.2.3.4, 10.0.0.7' }))).toBe('10.0.0.7');
    } finally {
      clearEnv();
    }
  });
});

describe('R8 REL-002 per-account login throttle', () => {
  it('locks the account after 5 failures regardless of IP (429)', () => {
    let now = 1_000_000;
    const throttle = new LoginThrottleService(() => now);
    for (let i = 0; i < 5; i++) throttle.recordFailure('t1', 'doc@clinic.org');
    expect(() => throttle.checkAllowed('t1', 'doc@clinic.org')).toThrow(/429|locked/);
    // A different account is unaffected.
    expect(() => throttle.checkAllowed('t1', 'other@clinic.org')).not.toThrow();
    // Lockout expires after 15 minutes.
    now += 16 * 60 * 1000;
    expect(() => throttle.checkAllowed('t1', 'doc@clinic.org')).not.toThrow();
  });

  it('email key is case/whitespace-insensitive (same bucket)', () => {
    const throttle = new LoginThrottleService();
    for (let i = 0; i < 5; i++) throttle.recordFailure('t1', '  DOC@clinic.org ');
    expect(() => throttle.checkAllowed('t1', 'doc@clinic.org')).toThrow();
  });

  it('success resets the counter', () => {
    const throttle = new LoginThrottleService();
    for (let i = 0; i < 4; i++) throttle.recordFailure('t1', 'doc@clinic.org');
    throttle.recordSuccess('t1', 'doc@clinic.org');
    expect(() => throttle.checkAllowed('t1', 'doc@clinic.org')).not.toThrow();
  });
});

describe('R8 FX-021 MFA fail-closed', () => {
  it('denies login (503) when the tenant policy cannot be loaded', async () => {
    const svc = new AuthService({} as any);
    await expect(
      svc.login(
        { email: 'doc@clinic.org', password: 'x' } as any,
        {} as any,
        't1',
        '127.0.0.1',
        'jest',
        undefined,
      ),
    ).rejects.toThrow(/policy unavailable/i);
  });

  it('denies login when mfaRequired is not a boolean (partial policy)', async () => {
    const svc = new AuthService({} as any);
    await expect(
      svc.login(
        { email: 'doc@clinic.org', password: 'x' } as any,
        {} as any,
        't1',
        '127.0.0.1',
        'jest',
        {} as any,
      ),
    ).rejects.toThrow(/policy unavailable/i);
  });
});
