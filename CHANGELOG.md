# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
