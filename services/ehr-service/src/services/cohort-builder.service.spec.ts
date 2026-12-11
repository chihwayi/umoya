import { BadRequestException } from '@nestjs/common';
import { CohortBuilderService } from './cohort-builder.service';

describe('CohortBuilderService', () => {
  // buildQuery is pure SQL construction — no access layer needed. Salts are
  // fresh random test values (never real); construction validates their shape.
  beforeEach(() => {
    const { randomBytes } = require('crypto');
    process.env.RESEARCH_PSEUDO_ID_SALT = randomBytes(32).toString('hex');
    process.env.RESEARCH_DATE_SHIFT_SALT = randomBytes(32).toString('hex');
  });
  let svc: CohortBuilderService;
  beforeEach(() => {
    svc = new CohortBuilderService(undefined as any);
  });

  it('rejects unknown cohort fields', () => {
    expect(() =>
      svc.buildQuery({ conditions: [{ field: 'DROP TABLE', operator: 'eq', value: '1' }], logic: 'AND' }),
    ).toThrow(BadRequestException);
  });

  it('builds correct parameterised SQL for sex = M', () => {
    const { sql, params } = svc.buildQuery({
      conditions: [{ field: 'sex', operator: 'eq', value: 'M' }],
      logic: 'AND',
    });
    // Schema + all sibling queries use p.gender (patients table has no sex column) —
    // R6 stale-expectation repair: same parameterised assertion, true column.
    expect(sql).toContain('p.gender = $1');
    expect(params).toEqual(['M']);
  });

  it('builds AND query for multiple criteria', () => {
    const { sql, params } = svc.buildQuery({
      conditions: [
        { field: 'sex', operator: 'eq', value: 'F' },
        { field: 'age_min', operator: 'gte', value: 15 },
      ],
      logic: 'AND',
    });
    // Schema + all sibling queries use p.gender (patients table has no sex column) —
    // R6 stale-expectation repair: same parameterised assertion, true column.
    expect(sql).toContain('p.gender = $1');
    expect(sql).toContain('AND');
    expect(params).toEqual(['F', 15]);
  });
});
