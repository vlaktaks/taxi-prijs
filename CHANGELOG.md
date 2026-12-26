# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.1](https://github.com/vlaktaks/taxi-prijs/releases/tag/v0.2.1) — 2026-12-26

### Changed

- Prepare the web app for https://ritradar24.nl/. Reinstall the PWA and
  re-enter local preferences on the new origin. Desktop storage is unchanged.
- Limit service worker caching to known shell assets and the root document.

### Fixed

- Place the desktop appointment form directly below the map and let the phone
  field span the full customer section.
- Use the browser's installation prompt when available and provide manual
  installation steps in iOS browsers without showing them in Tauri or standalone.

## 0.2.0

### Added

- Optional light theme, local car and van rates, official fare comparisons,
  an About dialog and browser-specific installation guidance.
- One-shot pickup lookup via PDOK with explicit confirmation. Availability
  depends on browser and platform permissions, including WebKitGTK on Linux.
- Optional customer phone number in outbound and return Google Calendar and ICS events.

### Changed

- Grouped ride actions below the fare, before the map. Updated fare wording
  and web and desktop previews.

### Fixed

- Allow vehicle cards to grow with wrapped rates and keep dialogs out of pull-to-refresh gestures.

### Privacy and security

- Keep web booking data in memory and desktop phones in the existing seven-day
  draft. Store non-sensitive preferences separately. Allow only the additional
  exact GitHub Issues URL in the desktop opener.

## [0.1.2] — 2026-12-25

### Fixed

- Calendar events use a random stable UUID per booking leg, so two rides with
  the same start time no longer share an ICS UID. `SEQUENCE` increases only
  when a later export of the same booking actually changes.
- The website no longer stores ride or customer drafts in `localStorage` on
  the shared GitHub Pages origin. An existing `taxi-prijs:draft:v1` key is
  removed without touching other apps. The Tauri app still keeps an isolated
  draft for 7 days and drops invalid, missing, future, or expired timestamps.
- Statutory maximums are shown only for a published tariff year. Dates outside
  2026–2027 no longer fall back to a neighbouring year.
- Ambiguous Europe/Amsterdam autumn times require an explicit CEST or CET
  choice. Nonexistent spring-forward times stay blocked.
- A timed-out route alternative is not cached as a complete result.
- Ride duration in the price breakdown is shown in minutes and seconds. The
  cent calculation still uses the real route duration.

### Changed

- Pull-to-refresh no longer requires an exact scroll position of zero. A soft
  refresh recalculates the current route in memory. A full reload asks first
  when unsaved ride data is open.
- Google Calendar privacy text states that opening the link already sends the
  filled appointment to Google.
- Dependabot ignores incompatible Vite and React-plugin major bumps until they
  can be upgraded together. Security updates are not ignored.

[0.1.2]: https://github.com/vlaktaks/taxi-prijs/compare/v0.1.1...v0.1.2

## [0.1.1] — 2026-12-25

### Added

- Native-style pull-to-refresh (`PullToRefresh`) for standalone PWAs and iOS
  WebKit touch sessions with rubber-band damping, taxi-yellow status badge,
  `prefers-reduced-motion` support, conflict guards for Leaflet map / inputs /
  dropdowns, automatic draft flush without extending the 7-day retention limit,
  and Tauri desktop exclusion.
- Numeric passenger count input field (`Aantal personen dat meegaat`) and
  payment method dropdown (`Betaalt via`: `Pin`, `Contant`, `Op rekening`,
  `Tikkie`) in the booking Agenda section, persisted in the local draft session
  and included in both Google Calendar pre-filled events and `.ics` exports.
- Official CodeRabbit v2 configuration (`.coderabbit.yaml`) with Dutch review
  output and path-scoped instructions for iOS/PWA, tariffs/calendar/privacy,
  service worker, Tauri 2 security, and CI/AUR packaging.
- Regression tests for iOS >= 16px input font-size invariants, horizontal
  overflow protections, pull-to-refresh state/damping/target guards, and
  passenger count calendar formatting (`src/lib/pullToRefresh.test.ts`,
  `src/lib/calendar.test.ts`).

### Changed

- Enhanced `.github/dependabot.yml` with `Europe/Amsterdam` weekly Monday
  schedules, `open-pull-requests-limit: 5`, scoped conventional commit prefixes,
  and minor/patch dependency groups across `npm`, `cargo` (`/src-tauri`), and
  `github-actions` while keeping major updates separate and never blocking
  security updates.
- Hardened `public/sw.js` update lifecycle so background updates wait cleanly
  instead of calling `skipWaiting()` mid-session (preventing lazy-chunk version
  mixing), promoting safely on pull-to-refresh (`SKIP_WAITING`) or next launch.
- Updated `README.md` and `AGENTS.md` with iOS PWA layout rules, pull-to-refresh
  behavior, passenger count booking details, and CodeRabbit/Dependabot notes.

### Fixed

- Fixed iOS Safari / iPhone 16 Pro standalone PWA horizontal viewport overflow
  on input focus by raising rendered font-sizes on all editable inputs
  (`.address-input`, `.text-input`, `.passenger-count-input`, date/time fields)
  from `14.1px` (`0.94rem` on `15px` root) to `16px` (preventing automatic iOS
  WebKit focus zoom), adding `overflow-x: clip` (with `hidden` fallback) and
  `overscroll-behavior-x: none` on `html, body`, enforcing `min-width: 0` /
  `max-width: 100%` / `overflow-wrap: anywhere` on long address suggestions and
   native iOS date/time controls, and eliminating outward focus outlines on text
  inputs.

[0.1.1]: https://github.com/vlaktaks/taxi-prijs/compare/v0.1.0...v0.1.1

## [0.1.0] — 2026-12-25

### Added

- One-page Dutch taxi fare calculator (`Taxi Prijs`) in a minimalist dark
  anthracite & taxi-yellow native-app interface with vendored local fonts
  (`Plus Jakarta Sans` and `JetBrains Mono`, SIL OFL 1.1).
- Structured Dutch address autocomplete via the official PDOK Locatieserver
  (Kadaster/BAG) with street, house number, postal code and city support,
  swap action, duplicate-location validation, keyboard navigation and
  `AbortController` request cancellation.
- Intermediate stops (`Tussenstops`): add, reorder, edit and remove stops with
  automatic route invalidation whenever addresses or stop order change.
- OpenStreetMap road routing and lazy-loaded Leaflet map view with start (`A`),
  intermediate (`1..n`) and destination (`B`) markers, route polylines,
  automatic bounds fitting, and genuine route alternatives (`Snelste route`,
  `Kortste route`, and `Langste alternatief` when distinct alternatives exist).
- Versioned Dutch statutory maximum taxi tariff model verified against
  Rijksoverheid for both **2026** and **2027** across `1–4 personen`
  (personenauto) and `5–8 personen` (taxibus), exact BigInt euro-cent rounding,
  and clear separation between statutory maximum indication and agreed fare.
- Integrated inline booking panel (`Maak afspraak`) with customer name, ride
  date/time, editable agreed fare (never silently overwritten on route edits),
  and full `Retour` support with separate return route calculation, custom
  return stops, and per-ride vs. total price scope.
- Keyless Google Calendar pre-filled appointment builder (`Europe/Amsterdam`
  CET/CEST DST-aware) generating separate calendar events for outbound and
  return rides, plus privacy-friendly `.ics` iCalendar export.
- Local-first draft session persistence (`localStorage`, 7-day expiry) surviving
  refreshes/restarts, with protected `Nieuwe rit` confirmation when customer
  data is present.
- Hand-rolled PWA manifest, icons and app-shell service worker for GitHub Pages.
- Standalone Tauri 2 Linux desktop app (`io.github.vlaktaks.taxiprijs`),
  single-instance focus, strict CSP, navigation lock, scoped URL opener
  allowlist, and Arch Linux AUR packaging (`aur/PKGBUILD`, `aur/.SRCINFO`).
- GitHub Actions CI (`build`, `desktop`, release-only GitHub Pages `deploy`),
  Dependabot configuration, and Vitest + Cargo unit test suites.

[0.1.0]: https://github.com/vlaktaks/taxi-prijs/releases/tag/v0.1.0
