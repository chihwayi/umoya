// R8 / S-009 + F-002 — CORS_ORIGINS interpolation + fail-closed parsing.
//
// Audit: CORS_ORIGINS carried an uninterpolated `${API_URL}` template
// that could never match a real Origin, and the effective allow-list was
// never logged. Fixed: `resolveCorsOrigins` interpolates ${VAR}/$VAR,
// drops entries referencing unset variables (never kept literally, never
// widened), and drops bare `*`.
import { resolveCorsOrigins } from '@umoya/config';

const lookup = (vars: Record<string, string>) => (name: string) => vars[name];

describe('R8 CORS origin resolution', () => {
  it('interpolates ${VAR} and $VAR entries', () => {
    expect(
      resolveCorsOrigins('https://${API_HOST}/app,$PORTAL_URL', lookup({
        API_HOST: 'clinic.umoya.health',
        PORTAL_URL: 'https://portal.umoya.health',
      })),
    ).toEqual(['https://clinic.umoya.health/app', 'https://portal.umoya.health']);
  });

  it('drops entries referencing unset variables (fail closed, never literal)', () => {
    const out = resolveCorsOrigins('https://a.example,https://${MISSING}/x', lookup({}));
    expect(out).toEqual(['https://a.example']);
    expect(out.some((o) => o.includes('${'))).toBe(false);
  });

  it('drops bare wildcards and empties, dedupes', () => {
    expect(
      resolveCorsOrigins('*, https://a.example, ,https://a.example', lookup({})),
    ).toEqual(['https://a.example']);
  });
});
