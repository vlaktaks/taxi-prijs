# AGENTS.md — taxi-prijs

Instructions for AI agents working in this repository.

## What this project is

A client-side, local-first Dutch taxi fare calculator with OpenStreetMap route
planning, intermediate stops, route alternatives, official Rijksoverheid maximum
tariff calculation, and pre-filled Google Calendar / `.ics` appointment
preparation. No backend, no account system, no trackers, no ads, no analytics,
no external font CDNs.

One shared React + TypeScript + Vite frontend ships as:

- the web app / PWA on GitHub Pages (`dist/`, hand-rolled manifest and service
  worker), and
- a standalone Tauri 2 desktop application on Linux (`src-tauri/`), which embeds
  `dist/` and stores local draft data in its dedicated WebKitGTK app directory.

## Stack rules

- Vite + React + TypeScript. No server-side framework.
- UI language: strictly Dutch (`nl`). Code, comments, commit messages, release
  notes and repository documentation: English.
- Persistence: web and PWA rides stay in memory. Only Tauri stores a temporary local draft in `localStorage`
  (`taxi-prijs:draft:v1`, auto-expiring after 7 days, explicitly erasable via
  `Nieuwe rit`). Never build a permanent customer database or unrequested ride
  history. Separate `taxi-prijs:` keys may store theme, rates and installation dismissal only.
- CSS without frameworks. Vendored fonts (`Plus Jakarta Sans` variable and
  `JetBrains Mono` 400/700, SIL OFL 1.1) live under `src/fonts/`.
- Map rendering: `leaflet` (lazy-loaded via `React.lazy`) using standard
  OpenStreetMap raster tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`)
  with visible ODbL attribution and a `fixthemap` link. WebGL map libraries are
  intentionally avoided so Tauri 2 on Linux/WebKitGTK/Wayland works reliably
  without weakening graphics or CSP protections.
- External providers are isolated behind adapter interfaces in
  `src/lib/providers/`:
  - Dutch address search: PDOK Locatieserver (`api.pdok.nl`, official Dutch
    government BAG open data; never use public Nominatim for autocomplete).
  - Car routing & genuine route alternatives: BRouter OpenStreetMap GeoJSON
    adapter (`brouter.de`). Never synthesize fake detours. Incomplete timeouts
    are not cached as a full result.
  - Never send customer names, agreed prices or booking metadata to geocoding,
    tile or routing endpoints.
- PWA is hand-rolled (`public/manifest.webmanifest`, `public/sw.js`). Service
  worker caches only same-origin app-shell assets (never bulk-caches external
  map tiles) and is skipped when `isTauri()` is true. Background updates do not
  call `skipWaiting()` mid-session; waiting workers activate cleanly via
  `SKIP_WAITING` on pull-to-refresh or on the next launch.
- iOS Safari & standalone PWA rules:
  - Keep rendered `font-size >= 16px` on every editable form control (`input`,
    `select`, `textarea`, including `.address-input`, `.text-input`, and
    `.passenger-count-input`) to prevent iOS WebKit automatic focus-zoom and
    resulting horizontal viewport panning.
  - Never add `user-scalable=no` or `maximum-scale=1` to the viewport meta tag
    (preserve accessibility zoom), and never use `100vw` layouts.
  - Keep `min-width: 0`, `max-width: 100%`, `overflow-wrap: anywhere` on long
    address/suggestion containers, and `overflow-x: clip` (with `hidden`
    fallback) on `html, body`.
  - Mobile pull-to-refresh (`src/components/PullToRefresh.tsx`,
    `src/lib/pullToRefresh.ts`) runs only in standalone PWAs and iOS WebKit
    touch contexts (never inside Tauri desktop or desktop browsers), refreshes
    routes in memory, and ignores gestures in dialogs or starting on the map,
    inputs, buttons, or suggestion listboxes.

## Desktop wrapper (Tauri 2)

- Keep the frontend shared; no separate desktop UI implementation.
- `src-tauri/` contains the minimal Rust wrapper. Identifier and Wayland app ID:
  `io.github.vlaktaks.taxiprijs`. Product name: `Taxi Prijs`. Binary:
  `taxi-prijs`. Desktop entry: `io.github.vlaktaks.taxiprijs.desktop`.
  On Linux `glib::set_prgname` sets the program name so Hyprland/Wayland sees
  the exact app ID.
- The Tauri window sets an explicit identifying `userAgent`
  (`TaxiPrijs/<version> (+https://github.com/vlaktaks/taxi-prijs)`) to comply
  with the OSMF Tile Usage Policy.
- Production embeds `dist/`; no local HTTP server, Python, browser or localhost
  port. `bundle.active` is false; Arch packaging lives in `aur/PKGBUILD`.
- Permitted Tauri plugins/capabilities are deliberately minimal:
  - `tauri-plugin-single-instance` (focus existing `main` window),
  - `tauri-plugin-opener` (`opener:allow-open-url` strictly allowlisted to
    `https://github.com/vlaktaks/taxi-prijs`,
    `https://github.com/vlaktaks/taxi-prijs/issues`,
    `https://calendar.google.com/calendar/render?*`,
    `https://www.openstreetmap.org/copyright`,
    `https://www.openstreetmap.org/fixthemap`, and the official Rijksoverheid
    taxi tariff URL),
  - custom `local-only` navigation guard allowing only embedded
    `tauri://localhost` / `http://tauri.localhost` (plus `http://localhost:5173`
    in debug builds),
  - custom Rust command `save_ics_export` that writes validated `VCALENDAR` data
    to `taxirit-afspraak.ics` (with `(1)`, `(2)` suffixes, `create_new`) in the
    user's Downloads folder without arbitrary path inputs.
- Do not add shell, filesystem, HTTP, updater, tray or autostart plugins.
- Keep `freezePrototype: true`, `withGlobalTauri: false`, and the restrictive
  CSP in `src-tauri/tauri.conf.json`.
- App data lives under `$XDG_DATA_HOME/io.github.vlaktaks.taxiprijs`; never
  delete it on startup, upgrade or uninstall.

## Commands

```bash
npm ci
npm run dev      # web development server
npm run lint     # strict TypeScript check
npm run test     # Vitest unit tests
npm run build    # tsc + vite build (web/PWA)
npm run preview  # serve dist (web/PWA)
npm run tauri build -- --no-bundle   # native desktop binary in src-tauri/target/release/taxi-prijs
```

Rust checks (after touching `src-tauri/`):

```bash
cd src-tauri
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
```

Do not commit `src-tauri/target/` or `src-tauri/gen/schemas/`; commit
`package-lock.json` and `src-tauri/Cargo.lock`.

## Versioning, release and GitHub Pages

Semantic versioning with major pinned at `0` until explicit user approval for
`1.0.0`:

- Bug fix: patch (`0.y.z` → `0.y.z+1`).
- Feature / significant design update: minor (`0.y.z` → `0.y+1.0`).
- Never bump versions, tag releases, deploy Pages or push to AUR without
  explicit user authorization.

Synchronized version locations: `package.json`, `package-lock.json`,
`src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`
(`userAgent`), `aur/PKGBUILD` + `aur/.SRCINFO`, GitHub Release tag, and the app
footer (`__APP_VERSION__`).

- Merges to `main` run CI (`build` + `desktop`) only; they never deploy Pages.
- GitHub Pages deploys exclusively on `release: published` in
  `.github/workflows/ci.yml`.
- AUR package (`taxi-prijs` in `aur/PKGBUILD` + `aur/.SRCINFO`): after a GitHub
  release tag is published, download the actual published tag archive, compute
  its real SHA-256, update `aur/PKGBUILD` and regenerate `aur/.SRCINFO` via
  `makepkg --printsrcinfo`, test a clean build, commit the packaging metadata,
  and push to `ssh://aur@aur.archlinux.org/taxi-prijs.git`. Never fabricate
  checksums.
- Recovery if Pages deploys but AUR push fails: fix the AUR metadata or SSH
  transport issue on a packaging branch, verify against the same published
  GitHub tag archive (do not retag or delete the published release unless the
  release artifact itself is defective), and push to AUR until `aur/PKGBUILD`,
  GitHub Release, and GitHub Pages all report the identical `0.y.z` version.

## Branch protection and repository automation

- `main` is protected by an active GitHub repository ruleset requiring pull
  requests and required CI status checks (`build`, `desktop`), blocking branch
  deletion and force-pushes. Owner (`vlaktaks`) retains explicit bypass actor
  status, matching `pomodoro-timer`.
- `.coderabbit.yaml` configures CodeRabbit (schema v2, Dutch review output,
  path-scoped instructions for React/iOS/PWA, tariffs/calendar/privacy, service
  worker, Tauri 2, and CI/AUR). On public OSS repositories with fewer than 10
  GitHub stars, hosted CodeRabbit may post a status comment requiring a manual
  `@coderabbitai review` trigger rather than running automatically; CodeRabbit
  is advisory and must not replace required CI checks (`build`, `desktop`) or
  independent code/security reviews.
- `.github/dependabot.yml` schedules weekly (`Europe/Amsterdam`) version-update
  PRs for `npm` (`/`), `cargo` (`/src-tauri`), and `github-actions` (`/`),
  grouping minor/patch updates while keeping major updates separate and never
  blocking security updates or auto-deploying releases.
