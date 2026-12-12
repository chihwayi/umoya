// R7 / FX-022 MPI RED — OR/AND precedence + trigram index + name variants.
//
// Audit: the phonetic duplicate query in registration-ai.service.ts
// mixes OR and AND without parentheses:
//
//   WHERE SIMILARITY(...) > 0.5 OR SOUNDEX(...) = (...)
//   AND (date_of_birth = $3 OR date_of_birth IS NULL)
//
// AND binds tighter, so the DOB gate applies ONLY to the SOUNDEX arm —
// the SIMILARITY arm matches same-name/different-DOB patients (DOB swaps
// slip through). Fixed: the OR group is parenthesised so DOB gates both
// arms. Companion: trigram GIN index on patient names (r7 bundle).
// Regression data uses Shona/Ndebele name variants + DOB swaps.
import { RegistrationAiService } from './registration-ai.service';

function svcWith(captured: { sql: string }, rows: any[]) {
  const tenantService: any = {
    getTenantDatabase: async () => ({
      query: jest.fn(async (sql: string) => {
        captured.sql = sql;
        return rows;
      }),
    }),
  };
  return new RegistrationAiService({} as any, tenantService, {} as any);
}

const ROWS = [
  // Tendai Moyo (Shona), exact DOB.
  { id: 'p-1', first_name: 'Tendai', last_name: 'Moyo', date_of_birth: '1990-01-01', phone_number: null, similarity: 1.0 },
  // Same name, SWAPPED DOB (day/month transposed) — a different person.
  { id: 'p-2', first_name: 'Tendai', last_name: 'Moyo', date_of_birth: '1990-10-01', phone_number: null, similarity: 1.0 },
  // Ndebele variant spelling, exact DOB.
  { id: 'p-3', first_name: 'Thandiwe', last_name: 'Ndlovu', date_of_birth: '1990-01-01', phone_number: null, similarity: 0.85 },
];

describe('R7 MPI phonetic match gating', () => {
  it('parenthesises the name-OR group so DOB gates BOTH arms', async () => {
    const captured = { sql: '' };
    const svc = svcWith(captured, ROWS);
    await svc.findPhoneticMatches('Tendai', 'Moyo', 't1', '1990-01-01');
    // The WHERE clause must open a paren group around the SIMILARITY arm
    // (bare `WHERE SIMILARITY... OR SOUNDEX... AND (dob...)` is the bug:
    // AND binds tighter, so DOB gates only the SOUNDEX arm).
    expect(captured.sql).toMatch(/WHERE\s*\(\s*SIMILARITY/);
    expect(captured.sql).toMatch(/\)\s*AND\s*\(date_of_birth/);
  });

  it('requests the DOB gate when a DOB is supplied (DOB swaps excluded)', async () => {
    const captured = { sql: '' };
    const svc = svcWith(captured, ROWS);
    await svc.findPhoneticMatches('Tendai', 'Moyo', 't1', '1990-01-01');
    expect(captured.sql).toContain('date_of_birth = $3');
  });

  it('omits the DOB gate when no DOB is supplied (recall preserved)', async () => {
    const captured = { sql: '' };
    const svc = svcWith(captured, ROWS);
    const out = await svc.findPhoneticMatches('Thandiwe', 'Ndlovu', 't1');
    expect(captured.sql).not.toContain('date_of_birth = $3');
    // Variant spelling still surfaces by similarity.
    expect(out.map((r) => r.id)).toContain('p-3');
  });
});
