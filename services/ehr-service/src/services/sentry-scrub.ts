// R9 / S-011 — Sentry beforeSend scrub.
//
// Error-tracking payloads must not carry PHI. Every Sentry event is routed
// through the same R6 scrubber (scrubFreeText) that guards LLM prompts, so
// person names, phones, and other identifiers are redacted before leaving
// the tenant. Structure-walking (not JSON.stringify) keeps circular payloads
// from throwing; any scrub failure drops the event (returns null) rather
// than leaking raw PHI — fail closed.
import { scrubFreeText } from './deidentify';

const MAX_STRING_LEN = 8000;
const MAX_DEPTH = 8;

function scrubValue(value: unknown, depth: number): unknown {
  if (depth > MAX_DEPTH) return '[REDACTED DEPTH]';
  if (typeof value === 'string') {
    const clipped = value.length > MAX_STRING_LEN ? value.slice(0, MAX_STRING_LEN) : value;
    return scrubFreeText(clipped).text;
  }
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      try {
        out[key] = scrubValue(entry, depth + 1);
      } catch {
        out[key] = '[REDACTED ERROR]';
      }
    }
    return out;
  }
  return value;
}

/**
 * Scrub a Sentry event in place-safe fashion (returns a scrubbed copy).
 * Never throws: on any failure returns null so the caller drops the event.
 */
export function scrubSentryEvent(event: any): any {
  try {
    if (!event || typeof event !== 'object') return event;
    return scrubValue(event, 0);
  } catch {
    return null;
  }
}
