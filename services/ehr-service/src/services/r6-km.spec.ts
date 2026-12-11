/**
 * R6 / FX-025 (RES-005) red→green: KM precision honesty + degenerate CI guard.
 * - Output carries 1e-3 by construction: assert exact 3dp rounding (6/7 →
 *   0.857), so no 1e-6 agreement can ever be advertised off this output.
 * - Degenerate inputs (all-events-at-t=0, single-subject event) must yield
 *   an EXPLICIT typed null CI (documented "variance undefined"), never an
 *   accidental NaN that only becomes null in JSON.
 * - CI clamp + tied-times + median-boundary assertions double as the
 *   mutation kill-set (see commit message for the mutant list).
 *
 * Red: degenerate CIs are NaN; clamp/ties/boundary unasserted.
 */
import { KaplanMeierService, SurvivalEvent } from './kaplan-meier.service';

describe('R6 FX-025 KM precision + degenerate guard (red→green)', () => {
  const svc = new KaplanMeierService();

  it('all-events-at-t=0 emits S=0 with explicit null CIs (not NaN)', () => {
    const events: SurvivalEvent[] = [
      { time: 0, event: true },
      { time: 0, event: true },
      { time: 0, event: true },
    ];
    const points = svc.compute(events);
    expect(points).toHaveLength(1);
    expect(points[0].survivalProbability).toBe(0);
    expect(points[0].lowerCI).toBeNull();
    expect(points[0].upperCI).toBeNull();
  });

  it('single-subject event emits S=0 with explicit null CIs (not NaN)', () => {
    const points = svc.compute([{ time: 4, event: true }]);
    expect(points).toHaveLength(1);
    expect(points[0].survivalProbability).toBe(0);
    expect(points[0].lowerCI).toBeNull();
    expect(points[0].upperCI).toBeNull();
    expect(Number.isNaN(points[0].lowerCI)).toBe(false);
    expect(Number.isNaN(points[0].upperCI)).toBe(false);
  });

  it('mid-list degeneracy nulls only from that point on (earlier CIs stay numeric)', () => {
    const events: SurvivalEvent[] = [
      { time: 1, event: true },
      { time: 5, event: true },
      { time: 5, event: true },
    ];
    const points = svc.compute(events);
    expect(points).toHaveLength(2);
    expect(typeof points[0].lowerCI).toBe('number');
    expect(typeof points[0].upperCI).toBe('number');
    expect(points[1].survivalProbability).toBe(0);
    expect(points[1].lowerCI).toBeNull();
    expect(points[1].upperCI).toBeNull();
  });

  it('normal-case CIs are finite numbers (no accidental nulls)', () => {
    const events: SurvivalEvent[] = [
      { time: 3, event: true },
      { time: 5, event: false },
      { time: 7, event: true },
      { time: 10, event: false },
    ];
    for (const p of svc.compute(events)) {
      expect(typeof p.lowerCI).toBe('number');
      expect(typeof p.upperCI).toBe('number');
    }
  });

  it('output precision is exactly 3dp (6/7 → 0.857, not 0.857143)', () => {
    const events: SurvivalEvent[] = Array.from({ length: 7 }, (_, i) => ({
      time: 5,
      event: i === 0,
    }));
    const points = svc.compute(events);
    expect(points[0].survivalProbability).toBe(0.857);
  });

  it('plain-Greenwood lower CI clamps at 0 (t=7 tail → [0, 0.936])', () => {
    const events: SurvivalEvent[] = [
      { time: 3, event: true },
      { time: 5, event: false },
      { time: 7, event: true },
      { time: 10, event: false },
    ];
    const t7 = svc.compute(events).find((p) => p.time === 7)!;
    expect(t7.lowerCI).toBe(0);
    expect(t7.upperCI).toBeCloseTo(0.936, 3);
  });

  it('tied event times at one t count together (single point)', () => {
    const events: SurvivalEvent[] = [
      { time: 5, event: true },
      { time: 5, event: true },
      { time: 5, event: false },
      { time: 9, event: false },
    ];
    const points = svc.compute(events);
    expect(points.filter((p) => p.time === 5)).toHaveLength(1);
    const t5 = points.find((p) => p.time === 5)!;
    expect(t5.survivalProbability).toBe(0.5);
    expect(t5.events).toBe(2);
    expect(t5.censored).toBe(1);
  });

  it('median triggers at exactly S=0.5 (boundary <=, not <)', () => {
    const events: SurvivalEvent[] = [
      { time: 5, event: true },
      { time: 5, event: true },
      { time: 5, event: false },
      { time: 9, event: false },
    ];
    expect(svc.medianSurvival(svc.compute(events))).toBe(5);
  });
});
