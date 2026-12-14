// R8 / S-006 — ONE server-side sanitization mechanism for clinical
// free text.
//
// Frontend escaping alone is not a write boundary: stored XSS in
// clinical notes and patient-app messages executes for every later
// reader. `sanitizeFreeText` escapes all HTML-significant characters so
// NO markup survives to storage, with zero dependencies (nothing new to
// audit). Plain clinical text without HTML-significant characters
// round-trips unchanged.

/** True when the value contains anything that looks like HTML markup. */
export function containsMarkup(value: unknown): boolean {
  if (typeof value !== 'string' || value.length === 0) return false;
  return /<[a-zA-Z!/][^>]*>/.test(value);
}

/**
 * Escape clinical free text for storage. Escapes `&<>"'` so browsers
 * render the text literally — `<script>`, event handlers, and
 * `javascript:` URIs cannot survive. Idempotent for already-escaped
 * entities is NOT guaranteed (double submission double-escapes `&`),
 * so apply exactly once at the write boundary.
 */
export function sanitizeFreeText(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
