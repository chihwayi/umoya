// R8 / S-006 RED — server-side sanitization of clinical free text.
//
// Audit: stored XSS in clinical free-text fields rendered back to other
// users (clinical notes, patient-app messages). Frontend escaping alone
// is not a boundary. Fixed: one `sanitizeFreeText` mechanism applied at
// the write boundary (message send/reply, medical-record create, allergy
// free-text items) — HTML-significant characters are escaped so no
// markup survives to storage, while plain clinical text round-trips
// byte-identical.
import { sanitizeFreeText, containsMarkup } from '../security/sanitize';

describe('R8 S-006 server-side sanitization', () => {
  it('escapes script payloads (no executable markup survives)', () => {
    const out = sanitizeFreeText(`<script>alert('PWNED')</script>Take <b>aspirin</b>`);
    expect(out).not.toContain('<script>');
    expect(out).not.toContain('<b>');
    expect(out).toContain('Take');
    expect(out).toContain('aspirin');
  });

  it('renders event-handler attributes and javascript: URIs inert (no live tags)', () => {
    const out = sanitizeFreeText(`<img src=x onerror=alert(1)> and <a href="javascript:alert(2)">link</a>`);
    // No live tag opens: browsers render the escaped text literally.
    expect(out).not.toMatch(/<[a-zA-Z]/);
    expect(out).toContain('link');
  });

  it('leaves plain clinical text alone (only HTML-significant chars escaped)', () => {
    expect(sanitizeFreeText('Penicillin rash, 2019. Review in 2 weeks.')).toBe(
      'Penicillin rash, 2019. Review in 2 weeks.',
    );
    expect(sanitizeFreeText('Take 2x daily with food & water')).toBe(
      'Take 2x daily with food &amp; water',
    );
  });

  it('detects markup for logging without throwing on hostile input', () => {
    expect(containsMarkup('<svg onload=alert(1)>')).toBe(true);
    expect(containsMarkup('plain note, 2 tablets')).toBe(false);
    expect(containsMarkup(undefined)).toBe(false);
  });
});
