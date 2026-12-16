# Landing Page — Design Second Opinion + Concept Notes

Static preview: [`index.html`](./index.html) (open directly in a browser; no
build step, no wiring into the site). This proposal is **not merged** and
changes nothing live.

## Honest critique of the current page

**What works.** The dark navy/teal/coral system is distinctive and owns the
"breath" brand; Fraunces headlines + Plus Jakarta Sans body is a confident,
editorial pairing; the compliance-badge strip and DHIS2 deep-dive are the
highest-trust elements on the page.

**1. Information density defeats hierarchy.** 119 module cards, 90 interest
options, 6 full-length audience sections, 25 badges, and an 84-item scrolling
feed compete at equal visual weight. Everything is emphasized, so nothing is.
A first-time visitor cannot answer "what is this, for me?" within 10 seconds.

**2. The 119-grid reads as a keyword dump.** Label/icon/color tiles with no
descriptions reward skimming but prove nothing — and they actively invite the
audit finding that counts ("25+ vs 40+") can't be reconciled. Breadth should
be *searchable*, not scrollable.

**3. Fake-live telemetry styling.** The "Umoya AI Live Feed / Active" panel
with precise KPIs (78%, 94%, **91% precision**) is static markup with no
sample disclaimer. Technical buyers (ministries, NGOs, hospital IT) recognise
this pattern instantly, and it discounts the real integrations underneath it.
Highest-priority visual fix.

**4. Conversion path is weak.** One "Request Guided Test Access" form sits far
below the fold; no sticky CTA in nav; no audience-specific next step (a clinic
owner and a researcher need different doors). Long page, single door.

**5. Typography is fine; scale discipline is the problem.** Fraunces at
display sizes across five competing H1-scale moments flattens the hierarchy.
One display moment (hero), everything else one notch down.

**6. Mobile.** 119 cards + 84 feed items + 6 audience blocks is a very long
scroll on a phone — exactly where the 8-language, offline-first audience
arrives from. Collapsible audiences and a capped, filterable module list would
cut the page to a third of its length.

**7. Theme risk.** Dark-everything looks premium on desktop but Mutlidirectional:
print/PDF-unfriendly for M&E officers, heavy on low-end devices, and the
low-contrast muted text (#5A78A0 on #070C17) strains WCAG AA in places.

## What the concept does differently

- **Light clinical theme** (paper/teal/ink) — cheaper to render, prints well,
  higher contrast; keeps Fraunces for display so the brand survives.
- **Outcome-led hero**: one promise ("One record"), one corrected trust strip
  (23 DHIS2 profiles — per the claims ledger — FHIR R4, 8 languages,
  offline-capable, X12). Sticky nav with persistent CTA.
- **Sample telemetry, labelled**: same panel shape, "SAMPLE DATA" badge and a
  caption naming the endpoints that would drive it live.
- **Honesty-badged AI**: Validated workflow / Composite signal / Coming soon
  tiers — turns the audit's hardest finding (mortality) into a design feature.
- **Searchable module explorer**: same 119 inventory + 6 undersold candidates
  surfaced, with search + 5 category filters and a live count. Breadth becomes
  a tool instead of a wall.
- **Audience tabs**: one panel, six lenses — cuts ~5 sections of scroll.
- **Precise standards strip**: C-CDA (not "CDA R2"), "DHIS2 ×23", scheduled +
  per-event push wording.

## Deliberately not carried over

Mortality "30-day badge" language, "real-time eligibility", unlabelled live
KPIs, and the 40+/25+ dual counts — all per
`remediation/LANDING_PAGE_CLAIMS_LEDGER.md`. Nothing removed that the ledger
verified as accurate; surrogate wording is flagged inline in the concept.
