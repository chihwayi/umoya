import { KaplanMeierService, SurvivalEvent } from './kaplan-meier.service';

describe('KaplanMeierService', () => {
  const svc = new KaplanMeierService();

  it('computes S(t=3) ≈ 0.75 for 4 patients with event at t=3', () => {
    const events: SurvivalEvent[] = [
      { time: 3, event: true },
      { time: 5, event: false },
      { time: 7, event: true },
      { time: 10, event: false },
    ];
    const points = svc.compute(events);
    expect(points[0].survivalProbability).toBeCloseTo(0.75, 2);  // (4-1)/4
    expect(points[0].atRisk).toBe(4);
    expect(points[0].events).toBe(1);
  });

  it('continues to S(t=7) ≈ 0.375 (0.75 × (2-1)/2)', () => {
    const events: SurvivalEvent[] = [
      { time: 3, event: true },
      { time: 5, event: false },
      { time: 7, event: true },
      { time: 10, event: false },
    ];
    const points = svc.compute(events);
    const t7 = points.find(p => p.time === 7)!;
    expect(t7.survivalProbability).toBeCloseTo(0.375, 2);
  });

  it('returns null median when survival never drops to 0.5 (all censored)', () => {
    const events: SurvivalEvent[] = [
      { time: 1, event: false },
      { time: 2, event: false },
    ];
    const points = svc.compute(events);
    expect(svc.medianSurvival(points)).toBeNull();
  });

  // R12 / Q-001: kill the three mutants that survived the original audit
  // (M1 Greenwood-zeroed, M2 clamps removed, M3 median off-by-one) plus
  // pin the R6 degenerate-variance branch. Tests only — no prod change.
  describe('mutation killers', () => {
    const fourPatient = (): SurvivalEvent[] => [
      { time: 3, event: true },
      { time: 5, event: false },
      { time: 7, event: true },
      { time: 10, event: false },
    ];

    it('M1: confidence interval has nonzero width (Greenwood accumulates)', () => {
      const t3 = svc.compute(fourPatient()).find((p) => p.time === 3)!;
      expect(t3.lowerCI).toBeCloseTo(0.326, 2);
      expect(t3.upperCI).toBe(1);
      expect(t3.lowerCI!).toBeLessThan(t3.survivalProbability);
      expect(t3.survivalProbability).toBeLessThan(t3.upperCI!);
    });

    it('M2: confidence interval is clamped to [0, 1]', () => {
      const points = svc.compute([
        { time: 1, event: true },
        { time: 4, event: false },
      ]);
      expect(points[0].survivalProbability).toBe(0.5);
      // Unclamped Greenwood CI would be [-0.193, 1.193].
      expect(points[0].lowerCI).toBe(0);
      expect(points[0].upperCI).toBe(1);
    });

    it('M3: median fires when survival hits exactly 0.5', () => {
      const points = svc.compute([
        { time: 5, event: true },
        { time: 9, event: false },
      ]);
      expect(points[0].survivalProbability).toBe(0.5);
      expect(svc.medianSurvival(points)).toBe(5);
    });

    it('degenerate input (all events at one time) yields explicit null CIs', () => {
      const points = svc.compute([
        { time: 5, event: true },
        { time: 5, event: true },
      ]);
      expect(points[0].survivalProbability).toBe(0);
      expect(points[0].lowerCI).toBeNull();
      expect(points[0].upperCI).toBeNull();
    });
  });
});
