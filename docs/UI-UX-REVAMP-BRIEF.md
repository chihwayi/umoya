# Umoya UI/UX Revamp — Full System Brief for Muse

Status: ready to execute
Owner sign-off required before each wave deploys (see "Execution model" below)
Created: 2026-12-17
Supersedes: `docs/UMOYA_BRAND.md` for all visual direction (see "Brand doc conflict" below)

---

## 1. Mission

The landing page (`umoyahealth.co.zw`) and the tenant-picker login page (`/tenants`) have already been rebuilt in a new design system — a light glass-morphism look, not the old dark teal/navy dashboard look the rest of the product still uses. Your job is to take that new design system and apply it to **everything else**: every page, every module dashboard, every modal, every popup, every toast/alert, every overlay, in the web app, and then do the equivalent sweep on the mobile app. One tenant opening Umoya today should not be able to tell that the login screen and the dashboard behind it were designed by different people in different eras. Right now they can.

This is a reskin, not a rebuild. Do not change behavior, routes, API calls, permissions, or business logic. Every button must still do what it did before. You are changing how things look and feel, and — where explicitly called out below — replacing a small number of genuinely broken/ugly patterns (native `window.confirm`/`alert`, one dark loading splash screen that was missed) with equivalents that look native to the new design.

---

## 2. What already exists — read these first, they are ground truth

Before touching anything, open and understand these four files. They are the actual, deployed, approved reference implementation. Don't reinvent the design system — extract it from these files and reuse it everywhere.

| File | What it defines |
|---|---|
| `ehr-frontend/src/pages/LandingPage.css` | The full design system: colors, font-face declarations, glass-card recipe, blob backgrounds, marquee/float animations, button styles, responsive breakpoints. This is the master stylesheet. |
| `ehr-frontend/src/pages/LandingPage.tsx` | Reference for how the design system is used in React: section structure, how buttons/cards/forms are composed, how `prefers-reduced-motion` is respected. |
| `ehr-frontend/src/pages/TenantDirectory.css` + `.tsx` | The reference for a **narrow, centered, single-purpose glass card** over a page with two blobs — this is the pattern for *every* login/auth-adjacent screen, not just the tenant picker. Also the reference for loading-skeleton rows, empty-state copy, and error-state-with-retry patterns you must reuse everywhere a list can fail to load. |
| `/Users/devoop/Downloads/umoya-website/` (the whole folder: `DESIGN.md`, `index.html`, `login.html`, `styles.css`, `script.js`) | The **original design template** both of the above were built from. `login.html` + the `.login-*` classes in `styles.css` are the base shape for every auth screen (centered card, two blobs, logo, heading, form, pill button). `DESIGN.md` documents the design tokens in prose — read it once, then trust the CSS files above as the literal implementation. |

### Design tokens, extracted (do not re-derive these, just use them)

```
Page background:        #F4F2FF, with large soft blurred color blobs (#C4B5FD, #FBCFE8, #FDE68A, #A5B4FC, #A7F3D0), 14s drift animation
Headings / ink:         #1E1B4B
Body text:               #3F3F46
Primary button:          gradient 135deg #312E81 → #4338CA, white text, pill shape (border-radius 999px)
Header / dark button:    solid #1E1B4B, white text, 8px corners
Button on indigo band:   amber #F59E0B, #1E1B4B text, 8px corners
Headline gradient text:  linear-gradient(90deg, #4338CA, #9D174D, #B45309), used via background-clip:text
Glass card:              background rgba(255,255,255,.58); border 1px solid rgba(255,255,255,.9);
                         box-shadow 0 18px 50px rgba(49,46,129,.12); backdrop-filter blur(18px) saturate(160%)
Font:                    Plus Jakarta Sans, weights 400–800, self-hosted
                         (already copied into ehr-frontend/src/fonts/, @font-face rules already in LandingPage.css —
                         reuse that file's @font-face block, don't re-copy font files per page)
Headings weight/tracking: font-weight 800, letter-spacing -0.035em
Card corners:             20px–32px depending on card size
Family/accent colors
  (for category-coded UI,
  e.g. module groups,
  severity labels):       #3730A3 (indigo), #9D174D (rose), #92400E (amber), #065F46 (green), #1E40AF (blue)
```

### A hard-won lesson — read this before writing any CSS

While building the landing page, a bug shipped to production that made two CTA buttons' text nearly unreadable (dark navy text on a dark navy/indigo button background). The cause: a broad rule `.landing a { color: #1E1B4B; }` (selector specificity: 1 class + 1 element = (0,1,1)) was silently beating a single-class button rule `.landing-btn-primary { color: #FFFFFF; }` (specificity (0,1,0)) — because the element-qualified selector has *higher* specificity than the single-class one, regardless of which one is written later in the file. The button's intended white text lost to the page-wide navy link color.

**The fix pattern**: whenever you write a page-wide "all links/all text in this scope are color X" rule, any button/CTA that needs a *different* color must win on specificity, not source order. Qualify the override with an ancestor class (e.g. `.landing .landing-nav-cta { color: #fff; }`, which is two classes = (0,2,0), beating (0,1,1) outright) rather than relying on the cascade's order. **Before marking any page/component done, actually read the computed `color` of every button and label via devtools or a quick Playwright `getComputedStyle` check — do not eyeball a screenshot and assume it's using the color you wrote in the CSS.** This exact bug also broke two of three "sample alert" cards on the hero (their color rule targeted an `<h3>` that one card had and the other two didn't — a markup/selector mismatch, not a cascade mismatch, but the same root lesson: verify computed styles, don't assume the selector matched).

Given the sheer number of pages in this sweep (166 routes), a handful of silent color/contrast misses are a certainty if you don't verify computed styles. Budget time for this. A page that "looks right" in a screenshot but has text at the wrong color on a background it happens to still read on by luck is not acceptable — check contrast explicitly on every background/text pairing you introduce, not just the ones that look obviously wrong.

### Brand doc conflict — resolve this explicitly before starting

`docs/UMOYA_BRAND.md` (dated 2026-05-29) describes a **different, older, dark-themed** design system: deep navy/teal (`#080E1A`, `#0AA98A`, `#111E35`), not the light glass-morphism system above. That document is now **stale for visual direction**. The new, approved, live system is the one in section 2 above, derived from the downloaded template, not from `UMOYA_BRAND.md`. Do not blend the two. If you need brand-voice/copywriting guidance (tone by surface, naming rules, "what not to do" on copy), `UMOYA_BRAND.md`'s non-visual sections still apply — just not its color palette, card styles, or button specs. Flag this doc for a rewrite/archive once the sweep is done; don't silently leave two contradictory design systems documented side by side.

---

## 3. Scope — what you are reskinning

This is a full-system sweep. Current inventory (verify counts yourself before starting each area — the codebase moves):

- **ehr-frontend**: 166 routes across `App.tsx`, ~142 page components (`src/pages/`), ~303 shared components (`src/components/`), spanning doctor/nurse/lab/radiology/pharmacy/billing/claims/telemedicine/analytics/population-health/compliance and 70+ other specialty dashboards (Oncology, Ophthalmology, ICU, NICU, Dialysis, ED, Blood Bank, etc).
- **Modals/overlays**: ~48 files matching `*Modal.tsx` / `*Dialog.tsx` (e.g. `CreatePatientModal`, `HIVPatientDetailModal`, `MedicationScannerModal`, `DrugSubstitutionModal`, `StockTransferModal`, `CreateAppointmentModal`, `CardiologyEncounterModal`, and more).
- **Notifications/toasts**: a custom in-house system (`GlobalNotification.tsx` + `useNotification` hook + `NotificationProvider`), not a third-party library. You are restyling this component, not replacing the library.
- **Native browser dialogs to eliminate**: at last count, exactly one file (`src/components/DischargeActions.tsx`) uses `window.confirm`/`window.alert`. Re-grep for `window.confirm(`, `window.alert(`, `window.prompt(`, bare `confirm(`, `alert(` at the start of your work — this count may have grown since the inventory was taken, and it only takes one missed `window.confirm` to put a jarring native OS dialog in the middle of an otherwise reskinned flow.
- **The route-transition loading screen**: `ehr-frontend/src/App.tsx`, the `RouteLoader` component (search for the text `"Loading workspace..."`). This is a Suspense fallback shown on every lazy-loaded route transition across the *entire* app — currently `bg-slate-950` with a dark slate-900 card and light-gray text. **This was caught live, post-deploy, by the owner, precisely because it still showed the old dark look right after the new light landing/login pages — it is highly visible and must be one of the very first things fixed, not something deferred to "later" in a module-by-module pass.**
- **Tenant EHR login page** (`/ehr/:tenantSlug`, component `ehr-frontend/src/pages/EHRLogin.tsx`) — see section 4, it has its own detailed spec, don't treat it as "just another page."
- **patient-portal**: separate app, ~50 page components (`RegisterPage`, `LoginPage`, `PatientDashboard`, `AppointmentsPage`, `MedicalRecordsPage`, `LabResultsPage`, etc.), same custom notification system, same `ProtectedRoute` pattern. Full sweep required here too — same design system, same component inventory discipline.
- **mobile app** (`/mobile`): React Native, ~47+ screens under `src/screens/`, own `design/` directory, currently on the **Sora** font family per the old brand doc. See section 6 — mobile needs the equivalent sweep, adapted for native constraints (no `backdrop-filter`/blur in the same way, different font-loading mechanism, platform-specific modal/alert patterns for iOS vs Android).
- **Registration/sign-up flows**: wherever a "register" flow exists for staff or patients (check patient-portal's `RegisterPage` and any staff/admin invite-acceptance flow) — same login-card pattern as section 4, adapted for form length.

---

## 4. Specific spec: the tenant EHR login page

This is the single most important page in this sweep besides what's already done, because it is simultaneously (a) the page every clinician sees every single day, and (b) the page that must *not* lose functionality clinics currently depend on.

**Visual base**: start from the downloaded template's `login.html` + `.login-card`/`.login-blob-a`/`.login-blob-b` pattern (same centered-glass-card-over-two-blobs shape already used for `/tenants`). Do not reuse `/tenants`' *content* — that page is for picking a clinic; this page is for logging into one specific, already-known clinic.

**What must be heavily modified from the template, to match what `EHRLogin.tsx` already does today** (read `ehr-frontend/src/pages/EHRLogin.tsx` in full before starting — this is not optional):

1. **Tenant branding fetch**: on mount, call `tenantApi.getTenantBySlug(tenantSlug)` (hits `GET /tenants/subdomain/{slug}`). This returns `clinicName`, `logoUrl`, `brandPrimaryColor`. Keep this exact call — do not change the API contract.
2. **Tenant logo**: render `tenant.logoUrl` if present, inside the login card where the template has its generic Umoya logo slot. If the tenant has no logo, fall back to a generated initials badge (the current implementation uses `getBrandInitials(name)` on a gradient chip) — keep this fallback, don't just show a broken image or blank space.
3. **Tenant name**: render `clinicName` prominently as the card's heading, in place of the template's generic "Welcome back" — e.g. "Welcome back to {clinicName}" or similar, your call on exact copy, but the tenant name must be the dominant piece of text, not a caption.
4. **Brand color theming**: the current page calls `applyTenantTheme(tenant.brandPrimaryColor)`, which sets a CSS variable (`--ehr-accent`) consumed by the fallback-initials gradient and likely other accents. Decide how much of the new design system's indigo/purple palette should defer to a tenant's custom brand color vs. stay fixed — at minimum, the fallback-logo-chip gradient and the primary sign-in button's accent should still respect a tenant's `brandPrimaryColor` if set, same as today, layered on top of the new glass-card shape (don't regress this to a fixed color for every tenant).
5. **Keep every existing auth-flow branch working, just reskinned**: MFA-required redirect, forced-password-change redirect, "requires two-factor setup" redirect, password-visibility toggle, forgot-password link, the tenant-branding cache (`cacheTenantBranding`) used so the branding doesn't flash blank on repeat visits. These are behavioral, not visual — don't touch the logic, only the markup/CSS around it.
6. **Feature badges/cards** (currently: "CDSS", "PostVisit AI", "FHIR-ready", "SNOMED CT", "Secure clinic routing" tags, plus three feature cards about CDSS+AI / care coordination / protected access, plus a "secure login" shield banner) — these can be kept, trimmed, or restyled to match the new system's pill/badge conventions, but don't silently delete tenant-facing trust signals without flagging it; your call on exact layout, just don't make the card busier than the clean template aesthetic allows. If something has to give to keep the card "sleek" per the template's spirit, trim copy, don't cram.

Net effect: visually, a clinician should see the same kind of clean centered glass card as `/tenants`, but the content inside unmistakably says "this is *your* clinic" (their logo, their name, their color), not "pick a clinic."

---

## 5. Non-negotiables (apply to every single page/modal/alert touched)

- **Text must be readable in every state.** Re-read section 2's cascade-specificity lesson. Check computed color/contrast, not just visual screenshots, especially for any button/badge/label placed on a colored or gradient background.
- **Mobile-friendly, no horizontal scroll, no "forever scrolling" pages** — same bar the landing page was held to. Verify at a narrow width (390px is the reference width already used) for every page, not just the ones that look obviously wide.
- **`prefers-reduced-motion` respected** everywhere blobs/floats/marquees/transitions are used, exactly as already implemented in `LandingPage.css`/`TenantDirectory.css` — copy that pattern, don't re-derive it.
- **No native browser dialogs.** Every `window.confirm`, `window.alert`, `window.prompt` becomes a glass-styled modal/toast consistent with the new system — see section 7 for the pattern.
- **Don't change behavior while reskinning.** If a page's current functionality seems wrong or outdated while you're in there, flag it in your wave report (section 8) — do not "fix" it silently as a drive-by. Scope creep here, across 166 routes, is exactly how a one-wave reskin turns into an unreviewable mess.
- **Preserve all existing API contracts, route paths, and prop interfaces.** This is CSS/markup/component-presentation work, not a refactor. If a component's internal structure genuinely needs to change to support the new look (e.g. splitting a modal's layout), keep its external props/behavior identical.
- **Use the existing custom notification system** (`GlobalNotification`/`useNotification`/`NotificationProvider`) for all toasts — restyle its rendering, don't introduce a second notification mechanism or a third-party library alongside it.
- **Self-hosted fonts only**, reuse the existing `@font-face` block and `src/fonts/` files already in the repo — don't add a Google Fonts link or a second font loading mechanism.

---

## 6. Mobile app sweep

The mobile app (`/mobile`) needs the equivalent visual language applied, adapted for React Native constraints:

- Current state: own `design/` directory, Sora font family (per the old, now-superseded brand doc), ~47+ screens under `src/screens/` (e.g. `AncCareScreen`, `IcuBedScreen`, `BillPaymentScreen`, `DischargeDocumentsScreen`, plus a `screens/reports/` subfolder).
- Decide and document (as part of your wave 1 deliverable, see section 8) whether mobile switches to Plus Jakarta Sans to match web, or keeps Sora for native-platform-feel reasons — this is a product decision, not yours to make silently; present the tradeoff, get a decision, then apply it consistently across all ~47 screens, not a mix.
- Native equivalents for the web's glass-morphism: React Native doesn't have `backdrop-filter` the same way web does (platform support is inconsistent) — figure out the right native approximation (e.g. semi-transparent surfaces with a subtle blur library already in use, if any, or a flat-but-matching color treatment) rather than attempting a literal CSS-to-RN port that silently degrades on one platform.
- Same non-negotiables as section 5 apply: no behavior changes, readable text in every state, respect reduced-motion / native equivalents (e.g. `AccessibilityInfo.isReduceMotionEnabled`).
- Native alert/confirm dialogs on mobile (`Alert.alert`, etc.) get the same treatment as web's `window.confirm`/`alert` — replace with an in-app styled equivalent, consistent with the new design language, not the OS-default alert sheet.

---

## 7. Pattern library to establish (build these once, reuse everywhere)

Rather than hand-rolling a new modal/toast/empty-state/error-state for each of the 48 modals and 166 pages, build a small set of shared, reusable building blocks first (wave 1, see section 8), styled per the new system, then apply them everywhere:

1. **Glass modal shell** — replaces the current ad-hoc modal styling across `*Modal.tsx`/`*Dialog.tsx` files. Centered or slide-in per existing UX, glass-card treatment, consistent header/body/footer slotting, consistent close affordance.
2. **Confirm/alert replacement for `window.confirm`/`window.alert`** — a small, reusable "are you sure?" / "heads up" component that replaces every native dialog call site. This is the component `DischargeActions.tsx` (and any others turned up by re-grepping) should be migrated to.
3. **Toast/notification restyle** — reskin `GlobalNotification.tsx` to match (pill/card shape, color-coded by severity using the family-accent palette from section 2, not browser-default red/green).
4. **Loading skeleton** — reuse the shimmer-row pattern already built for `TenantDirectory.tsx` (`.tenant-skeleton-row`) as the standard loading placeholder across list-heavy pages, instead of ad-hoc spinners.
5. **Empty state** — reuse the "No clinic by that name..." pattern's structure (icon/message/optional action) as the standard empty-state block.
6. **Error state with retry** — reuse `/tenants`' connection-error-plus-retry-plus-manual-fallback pattern as the standard for any page/widget that fetches data and can fail.
7. **Route-level loading screen** — the `RouteLoader` fix from section 3, built once, used for all 166 routes' Suspense fallback.

Building these as real, reusable components (not copy-pasted per page) is the only way 166 routes get done coherently in one wave.

---

## 8. Execution model — staged waves, reviewed before each deploy

This is explicitly **not** "build everything then ship once." Structure the work as follows:

**Wave 0 — plan**: Re-run the inventory greps yourself (route list, modal list, `window.confirm` usages, notification call sites) since time has passed since this brief's numbers were taken. Propose a concrete ordering of waves 1+ (by module/area) and the mobile-font decision point from section 6. Get this plan reviewed before writing page-level code.

**Wave 1 — pattern library + highest-visibility fixes**: Build the shared components from section 7. Fix the `RouteLoader` splash screen (section 3) immediately — it's the single most visible inconsistency left and the cheapest to fix. Ship the tenant EHR login page (section 4). This wave alone should already make the product feel coherent at its two most-trafficked entry points (route transitions + daily login).

**Waves 2+ — module by module**: Work through the page/component inventory in logical groups (e.g. "doctor workflows," "nurse workflows," "billing/claims," "lab/radiology/pharmacy," "admin/compliance," "patient portal," "mobile"), each as its own wave with its own commit(s).

**Per-wave loop, every time, no exceptions**:
1. Implement the wave's pages/components against the design tokens in section 2, using the shared patterns from section 7.
2. Compare against the template (`/Users/devoop/Downloads/umoya-website/`) and the two reference implementations (`LandingPage`/`TenantDirectory`) — side by side, not from memory.
3. Verify computed styles (not just screenshots) for contrast/readability per section 5, and verify at both a wide and a narrow (390px) viewport.
4. Modify based on what the comparison turns up.
5. Only once genuinely satisfied — commit the wave with a clear message, and only then deploy that wave.
6. Report back (brief, factual): what shipped, what was deferred and why, anything flagged per section 5's "don't silently fix unrelated things" rule, and any product decisions (like the mobile font question) that need an answer before the next wave.

This loop (implement → compare → verify → modify → commit → deploy → report) repeats per wave until the full inventory in section 3 is covered. "One wave" in the sense the owner asked for means one continuous piece of work with a clear finish line — not one undifferentiated commit touching 166 routes at once with no checkpoint to catch a repeat of the section 2 cascade bug before it reaches production 166 times over instead of twice.

---

## 9. Definition of done

- Every route in `App.tsx` renders using the new design system's tokens — no remaining `bg-slate-950`/dark-navy-dashboard-era styling unless a specific page was explicitly deferred and flagged.
- Zero native `window.confirm`/`window.alert`/`window.prompt` call sites remain in `ehr-frontend` or `patient-portal`.
- `RouteLoader` and the tenant EHR login page are reskinned and live.
- All ~48 modals use the shared glass modal shell.
- The notification system is restyled, not replaced.
- Mobile app screens are visually consistent with each other post-sweep (whichever font/blur decision was made applied uniformly, not partially).
- Every background/text color pairing introduced during the sweep has had its contrast verified by computed style, not eyeballed.
- `docs/UMOYA_BRAND.md` has been flagged/updated to stop contradicting the live design system.
