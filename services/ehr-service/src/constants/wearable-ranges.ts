export type ReadingType =
  | 'bp_systolic'
  | 'bp_diastolic'
  | 'glucose'
  | 'heart_rate'
  | 'spo2'
  | 'weight';

/** Every value in ReadingType, for runtime validation at the ingest boundary
 * (the union alone is compile-time only and cannot stop a garbage string). */
const ALL_READING_TYPES: readonly string[] = [
  'bp_systolic',
  'bp_diastolic',
  'glucose',
  'heart_rate',
  'spo2',
  'weight',
];

export function isKnownReadingType(value: unknown): value is ReadingType {
  return typeof value === 'string' && ALL_READING_TYPES.includes(value);
}

/**
 * R9 / P-008 — explicit allowlist of reading types that can trigger a
 * CRITICAL flag. Weight is deliberately excluded (it carries no critical
 * bounds); unknown types are not listed anywhere and can never yield a
 * 'Critical ...' reason.
 */
export const CRITICAL_READING_TYPES: readonly ReadingType[] = [
  'bp_systolic',
  'bp_diastolic',
  'glucose',
  'heart_rate',
  'spo2',
];

export interface ReferenceRange {
  low: number;
  high: number;
  criticalLow?: number;
  criticalHigh?: number;
  /** Basis of the cutoffs — operational defaults pending named clinician
   * confirmation (NEEDS_CLINICAL_REVIEW.md R9 entry). */
  source: string;
}

const OPERATIONAL_DEFAULT = 'operational default — pending clinician confirmation';

export const REFERENCE_RANGES: Record<ReadingType, ReferenceRange> = {
  bp_systolic:  { criticalLow: 80,  low: 90,  high: 140, criticalHigh: 180, source: OPERATIONAL_DEFAULT },
  bp_diastolic: { criticalLow: 50,  low: 60,  high: 90,  criticalHigh: 120, source: OPERATIONAL_DEFAULT },
  glucose:      { criticalLow: 3.0, low: 3.9, high: 10.0, criticalHigh: 13.9, source: `${OPERATIONAL_DEFAULT} (mmol/L)` },
  heart_rate:   { criticalLow: 40,  low: 50,  high: 100, criticalHigh: 150, source: OPERATIONAL_DEFAULT },
  spo2:         { criticalLow: 88,  low: 92,  high: 100, source: `${OPERATIONAL_DEFAULT} (%)` },
  weight:       { low: 30, high: 250, source: `${OPERATIONAL_DEFAULT} (kg plausibility window)` },
};

export function flagReading(
  type: ReadingType,
  value: number,
): { flagged: boolean; reason?: string } {
  // Unverifiable input fails closed: a non-numeric value is flagged invalid
  // with a stated reason (warning-grade, never a silent pass), not cleared.
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { flagged: true, reason: `Invalid ${String(type)}: non-numeric value` };
  }
  const range = (REFERENCE_RANGES as Record<string, ReferenceRange | undefined>)[type as string];
  if (!range) return { flagged: false };

  // Only allowlisted types may yield a Critical reason — even if a range
  // ever gains critical bounds, a non-listed type cannot escalate silently.
  const canBeCritical = (CRITICAL_READING_TYPES as readonly string[]).includes(type as string);
  if (canBeCritical && range.criticalLow !== undefined && value < range.criticalLow)
    return { flagged: true, reason: `Critical low ${type}: ${value}` };
  if (canBeCritical && range.criticalHigh !== undefined && value > range.criticalHigh)
    return { flagged: true, reason: `Critical high ${type}: ${value}` };
  if (value < range.low) return { flagged: true, reason: `Low ${type}: ${value}` };
  if (value > range.high) return { flagged: true, reason: `High ${type}: ${value}` };

  return { flagged: false };
}
