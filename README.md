# Taxi Prijs

Nederlandse taxi-prijscalculator met geïntegreerde OpenStreetMap-routeplanner,
door de overheid vastgestelde maximumtarieven, eigen tarieven en Google Agenda-afspraakfunctie. Volledig
local-first: geen eigen backend, geen accountsysteem, geen trackers, geen
advertenties, geen analytics en geen externe font-CDN's.

Eén gedeelde React + TypeScript + Vite-codebase verschijnt in twee vormen:

- **Web / PWA:** direct bruikbaar en installeerbaar via GitHub Pages met een
  handgeschreven manifest en app-shell serviceworker.
- **Desktop:** zelfstandige Tauri 2-applicatie voor Linux (Arch/Omarchy/Hyprland).
  De productiebinary bevat de gebouwde frontend (`dist/`) en slaat tijdelijke
  conceptgegevens op in een eigen WebKitGTK-datamap, zonder Python-server,
  localhost-poort of browserafhankelijkheid.

Broncode: **v0.2.1**. Zie [GitHub Releases](https://github.com/vlaktaks/taxi-prijs/releases/latest)
voor de laatst gepubliceerde versie.

[![MIT license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![CI](https://github.com/vlaktaks/taxi-prijs/actions/workflows/ci.yml/badge.svg)](https://github.com/vlaktaks/taxi-prijs/actions/workflows/ci.yml)
[![Website](https://img.shields.io/badge/web-ritradar24.nl-f5c400.svg)](https://ritradar24.nl/)
[![AUR](https://img.shields.io/aur/version/taxi-prijs?color=1793d1&label=AUR)](https://aur.archlinux.org/packages/taxi-prijs)

---

### Screenshots

#### Desktop · Chromium (1440 CSS-pixels, schaal 1,25)

<p>
  <img src="docs/screenshots/desktop.png" alt="Desktop, donker thema" width="48%" />
  <img src="docs/screenshots/desktop-light.png" alt="Desktop, licht thema" width="48%" />
</p>

#### Mobiel · geëmuleerde Chromium-viewport (390 CSS-pixels)

<p>
  <img src="docs/screenshots/mobile.png" alt="Taxi Prijs mobiele weergave" width="320" />
  <img src="docs/screenshots/mobile-light.png" alt="Mobiel, licht thema" width="320" />
</p>

<details>
<summary>Ritberekening, tarieven en afspraak (web)</summary>

![Route en ritacties](docs/screenshots/route.png)
![Tariefinstellingen](docs/screenshots/settings.png)
![Afspraak met fictieve klantgegevens](docs/screenshots/booking.png)

</details>

---

### Features

- **One-page prijscalculator:** standaard donker, met een optioneel licht thema.
  `Nieuwe rit` en `Maak afspraak` staan bij de berekening, boven de kaart op
  smalle schermen. Via ⓘ vind je de tariefbron en [GitHub Issues](https://github.com/vlaktaks/taxi-prijs/issues).
- **Huidige locatie:** na bevestiging gaat één meting naar PDOK om een adres
  in de buurt te zoeken. Controleer het huisnummer. De route gebruikt het
  gevonden adres. Locatie vereist toestemming, een veilige context en
  platformondersteuning; vul op Linux/WebKitGTK zo nodig zelf het adres in.
- **Nederlandse adresinvoer (PDOK BAG):** gestructureerde adressuggesties op
  straat, huisnummer, postcode en woonplaats met verwisselknop (`⇅`),
  toetsenbordnavigatie en `AbortController`-annulering van verouderde zoekopdrachten.
- **Tussenstops:** tot 12 tussenstops per rit toevoegen, verplaatsen (`↑`/`↓`),
  corrigeren of verwijderen in exacte routevolgorde zonder verborgen
  herordening. Elke wijziging markeert een eerdere routeberekening direct als
  verouderd totdat opnieuw is berekend.
- **Echte OpenStreetMap-routeberekening & routealternatieven:** toont
  daadwerkelijke autoroutes op de kaart met automatische zoom/bounds en laat
  wisselen tussen `Snelste route`, `Kortste route` en (indien echt beschikbaar)
  `Langste alternatief` — zonder ooit kunstmatige omwegen te verzinnen.
- **Officiële Rijksoverheid-maximumtarieven (2026 & 2027):** ondersteunt zowel
  `1–4 personen` (personenauto) als `5–8 personen` (taxibus) met exacte
  eurocent-afronding en automatische tariefselectie op basis van de gekozen
  ritdatum.
- **Geïntegreerd boekingspaneel (`Maak afspraak`):** inline paneel (`Klant →
  Ritgegevens → Agenda`) met optioneel telefoonnummer en onderscheid tussen prijsindicatie en
  het daadwerkelijk door de chauffeur afgesproken ritbedrag, directe
  getalsinvoer voor het daadwerkelijke aantal personen én keuze voor betaalwijze
  (`Pin`, `Contant`, `Op rekening`, `Tikkie`).
- **Retourritten:** afzonderlijke datum, ophaaltijd, aanpasbare retouradressen,
  eigen tussenstops, eigen routeberekening, keuze tussen totaalprijs of prijs
  per enkele rit, en twee losse agenda-afspraken (heen- en terugrit).
- **Google Agenda & `.ics`-export:** werkt zonder OAuth-tokens of API-secrets
  via vooraf ingevulde Google Agenda-templates (`Europe/Amsterdam`, inclusief
  winter- en zomertijd, aantal personen en betaalwijze) plus directe
  `.ics`-download.
- **Native-achtige iOS & mobiele PWA-ervaring:** geen ongewenste focuszoom of
  horizontale viewport-overflow op iPhone (alle invoervelden `>= 16 px`,
  safe-area-insets en krimpveilige containers) plus een vloeiende pull-to-refresh
  bovenaan het scherm. Op de website vernieuwt dat de route in het geheugen; een
  volledige herlaadactie vraagt bevestiging als er nog ritgegevens openstaan.
- **Veilig conceptbeheer (`Nieuwe rit`):** de desktopapp bewaart een tijdelijk
  concept in de eigen WebKit-datamap, maximaal 7 dagen vanaf creatie. De
  website en PWA houden klant- en ritgegevens uitsluitend in het geheugen.

---

### Live PWA (GitHub Pages)

Open direct in de browser of installeer als standalone PWA op telefoon en desktop:

**https://ritradar24.nl/**

Stap je over van `https://vlaktaks.github.io/taxi-prijs/`? Noteer eerst je
eigen tarieven. De oude installatie en serviceworker kunnen de oude versie
blijven openen. Installeer de PWA zo nodig opnieuw via het nieuwe domein en
controleer de nieuwe installatie voordat je de oude verwijdert. Tarieven,
thema en installatievoorkeuren blijven per domein gescheiden. Stel ze opnieuw
in op het nieuwe domein. De desktopapp behoudt zijn eigen opslag.

Kies `Installeren` als de browser installatie aanbiedt. In browsers op iPhone
en iPad opent die knop instructies: kies `Deel` → `Zet op beginscherm`,
schakel indien beschikbaar `Open als webapp` in en tik op `Voeg toe`.
Ontbreekt deze optie, open de site dan in Safari. De app toont geen installatiebanner
in Tauri of in de geopende standalone PWA. Sluiten onderdrukt de melding
30 dagen als lokale opslag beschikbaar is.

> [!NOTE]
> GitHub Pages wordt uitsluitend bijgewerkt vanuit gepubliceerde GitHub Releases
> (`release: published`), nooit vanuit losse commits op `main`.

---

### Installatie via AUR (Arch Linux / Omarchy)

```bash
yay -S taxi-prijs
```

Het pakket bouwt de native Tauri 2-binary vanuit de vrijgegeven broncode en
installeert:

- `/usr/bin/taxi-prijs`
- `/usr/share/applications/io.github.vlaktaks.taxiprijs.desktop`
- `/usr/share/icons/hicolor/{192x192,512x512,scalable}/apps/taxi-prijs.*`
- `/usr/share/licenses/taxi-prijs/LICENSE`

Geen Python-server, geen Chromium-wrapper en geen localhost-poort. Upgrades en
verwijdering laten lokale gebruikersdata in
`~/.local/share/io.github.vlaktaks.taxiprijs` ongemoeid.

---

### Lokale ontwikkeling (Web / PWA)

```bash
npm ci
npm run dev
```

Open de getoonde URL (standaard `http://localhost:5173`).

---

### Desktop-ontwikkeling en Tauri-build

Vereisten op Arch Linux / Omarchy: `nodejs`, `npm`, `rust` (`cargo`), `pkgconf`,
`gtk3`, `webkit2gtk-4.1`, `libsoup3` en `dbus`.

```bash
npm ci
npm run tauri build -- --no-bundle
```

De zelfstandige binary verschijnt in `src-tauri/target/release/taxi-prijs`.
Controleer het versienummer via de CLI:

```bash
src-tauri/target/release/taxi-prijs --version
# taxi-prijs 0.2.1
```

Desktop-eigenschappen:

- App ID & Wayland/Hyprland `class`: `io.github.vlaktaks.taxiprijs`.
- Single-instance: een tweede start activeert het bestaande venster.
- Venster: `1180×820` standaard (`360×580` minimum), resizable met normale
  vensterdecoraties, getest op Wayland/Hyprland met fractional scaling `1.25`
  en ultrawide `3440×1440`.

---

### Door de overheid vastgestelde maximumtarieven

De tariefberekening volgt de officiële regeling van de Rijksoverheid:
[Wat zijn de kosten voor een taxi?](https://www.rijksoverheid.nl/documenten/vraag-en-antwoord/taxi/wat-zijn-de-kosten-voor-een-taxi)
(geverifieerd op 2026-12-25).

| Categorie | Jaar | Maximum starttarief | Maximum kilometertarief | Maximum tijdtarief |
|-----------|------|---------------------|-------------------------|--------------------|
| **Personenauto (1–4 personen)** | 2026 | € 4,31 | € 3,17 / km | € 0,52 / min |
| **Taxibus (5–8 personen)** | 2026 | € 8,77 | € 4,00 / km | € 0,59 / min |
| **Personenauto (1–4 personen)** | 2027 | € 4,50 | € 3,31 / km | € 0,55 / min |
| **Taxibus (5–8 personen)** | 2027 | € 9,16 | € 4,17 / km | € 0,62 / min |

Formule per aaneengesloten enkelvoudige rit (één starttarief, ook met tussenstops):

```text
indicatie = starttarief + (afstand_km × kilometertarief) + (reisduur_min × minuuttarief)
```

Alle bedragen worden in `src/lib/tariffs.ts` met exacte integer/BigInt-rekenkunde
tot op de eurocent (`half-up`) berekend.

**Belangrijk onderscheid:**

1. **Indicatie maximumtarief:** de berekende bovengrens voor de
   opstapmarkt op basis van de geschatte route en rijtijd (geen bindende offerte;
   verkeer kan de werkelijke rijtijd veranderen).
2. **Werkelijk afgesproken ritprijs:** het vaste bedrag dat de chauffeur met de
   klant overeenkomt en in het boekingspaneel invoert. Bij een latere
   routewijziging wordt dit afgesproken bedrag **nooit stilzwijgend overschreven**,
   maar toont de interface dat de prijsindicatie is gewijzigd.

Via het tandwiel kun je **eigen tarieven** per voertuig opslaan of de
standaardtarieven herstellen. De app rekent bestaande routes opnieuw door
zonder nieuwe routeaanvraag. Een eigen indicatie staat los van het afgesproken
bedrag. De app vergelijkt deze met de officiële indicatie als er voor de
ritdatum een tabel bestaat. Voor de opstapmarkt gelden maxima per onderdeel;
spreek een vaste prijs vóór vertrek af.

---

### Technische architectuur, netwerkdiensten & OpenStreetMap-attributie

Externe diensten zijn geïsoleerd achter vervangbare adapters in
`src/lib/providers/`:

| Onderdeel | Dienst / Host | Doel & Licentie / Voorwaarden | Verzonden gegevens |
|-----------|---------------|-------------------------------|--------------------|
| **Adreszoeken** | `https://api.pdok.nl/bzk/locatieserver/search/v3_1` | PDOK Locatieserver (Kadaster / BAG). Geen publieke Nominatim-autocomplete. | Zoekterm, adres-ID of na bevestiging coördinaten voor `/reverse` |
| **Autorouting** | `https://brouter.de/brouter` (`BRouterRoutingProvider`) | Open-source OpenStreetMap-autorouting (`car-fast` / `car-eco` + echte alternatieven). Time-outs worden niet als “geen route” gecachet. | Uitsluitend lengte- en breedtegraden (`lon,lat`) van routepunten |
| **Kaarttegels** | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` via Leaflet | Standaard OSM-rastertegels conform OSMF Tile Usage Policy (eigen `User-Agent` in Tauri, standaard HTTP-caching, geen bulk/offline-prefetch, zichtbare ODbL-attributie + `fixthemap`-link). | Zichtbare kaarttegel-coördinaten (`z/x/y`) |
| **Agenda** | `https://calendar.google.com/calendar/render?action=TEMPLATE&...` | Alleen geopend in een nieuw browsertabblad / externe systeem-browser wanneer de chauffeur zelf op `Toevoegen aan Google Agenda` klikt. | Alleen het door de chauffeur ingevulde afspraakconcept |

Kaartgegevens © [OpenStreetMap](https://www.openstreetmap.org/copyright)-bijdragers
(ODbL). Zichtbare attributie en een directe link naar
[openstreetmap.org/fixthemap](https://www.openstreetmap.org/fixthemap) zijn
geïntegreerd onder de kaart.

---

### Privacy, beveiliging & Google Agenda

- **Geen klantcontactgegevens naar kaart- of routeproviders:** klantnamen, telefoonnummers, datums,
  tijden en afgesproken prijzen verlaten de applicatie nooit richting PDOK,
  BRouter of OpenStreetMap.
- **Google Agenda zonder API-keys of OAuth:** de knop opent een vooraf ingevulde
  link. Daarmee worden de afspraakgegevens inclusief een ingevuld telefoonnummer al aan Google doorgegeven, ook als
  de afspraak daarna niet wordt opgeslagen. Gebruik `.ics` om de gegevens lokaal
  te houden.
- **Voorkeuren:** `taxi-prijs:theme:v1`, `taxi-prijs:rates:v1` en
  `taxi-prijs:install:v1` bevatten alleen thema, eigen tarieven en de eindtijd
  van de bannerpauze. `Nieuwe rit` behoudt deze voorkeuren. Browser- of
  appgegevens wissen, herinstallatie of bepaalde updates kunnen ze verwijderen.
- **Opslag:** website en PWA houden rit en telefoonnummer alleen in het geheugen.
  De oude
  sleutel `taxi-prijs:draft:v1` wordt bij het openen verwijderd, zonder andere
  sites op dezelfde origin te wissen. Alleen de Tauri-app bewaart een concept,
  maximaal 7 dagen, en negeert corrupte of toekomstige tijdstempels.
- **Tauri-hardening:** `freezePrototype: true`, `withGlobalTauri: false`,
  restrictieve CSP, `local-only` navigatieslot en een strikte `opener`-allowlist
  zonder shell- of algemene bestandssysteemtoegang.
- **Lokale fonts:** `Plus Jakarta Sans` (variabel 400–700) en `JetBrains Mono`
  (400/700) zijn lokaal gevendord onder `src/fonts/` met bijbehorende SIL Open
  Font License 1.1-teksten onder `licenses/`.

---

### Offlinebeperkingen

- **Wat offline werkt:** de geïnstalleerde PWA- en Tauri-appshell (inclusief
  gecompileerde JS-, CSS- en fontbundels) start volledig offline op, inclusief
  het bekijken van de appschil. Op de website zijn ritgegevens alleen in het
  geheugen van de open sessie aanwezig en verdwijnen bij een volledige herlaadactie.
  De desktopapp kan een lokaal concept tonen tot de bewaartermijn van 7 dagen.
  Voor een agenda-export met
  actuele afstand en rijtijd moet de route minstens één keer in de huidige
  sessie online berekend zijn.
- **Wat netwerk vereist:** nieuwe adreszoekopdrachten (PDOK), nieuwe
  routeberekeningen (BRouter) en nog niet door de browser gecachte
  OpenStreetMap-kaarttegels vereisen een actieve internetverbinding. De app
  meldt dit expliciet en downloadt conform het OSMF-tegelbeleid nooit bulk-kaarten
  op de achtergrond.

---

### Repository-automatisering (CodeRabbit & Dependabot)

- **CodeRabbit (`.coderabbit.yaml`):** geconfigureerd volgens CodeRabbit schema
  v2 met projectspecifieke instructies voor iOS/PWA-layout, pull-to-refresh,
  tarief- en tijdzoneberekeningen, Tauri 2-security en AUR-packaging. Op
  publieke open-sourcerepositories met minder dan 10 GitHub-sterren vereist de
  gehoste CodeRabbit-app een handmatige trigger (`@coderabbitai review` of het
  vinkje in de PR-statusreactie). CodeRabbit is adviserend en vervangt nooit de
  verplichte CI-checks (`build`, `desktop`) of onafhankelijke reviews.
- **Dependabot (`.github/dependabot.yml`):** controleert wekelijks op maandag
  (`Europe/Amsterdam`) op updates voor `npm` (`/`), `cargo` (`/src-tauri`) en
  `github-actions` (`/`). Minor- en patch-updates worden gegroepeerd, major
  updates verschijnen als afzonderlijke PR's ter beoordeling, en Dependabot-PR's
  publiceren nooit automatisch een release of GitHub Pages-deployment.

---

### Verificatie & tests

```bash
npm ci
npm run lint     # Strikte TypeScript-controle
npm run test     # Vitest: tarieven (2026/2027), routekeuze, tussenstops, DST/kalender, opslag
npm run build    # Productiebundel voor Web/PWA
npm audit        # Dependency-audit
```

Optioneel: start `npm run preview -- --host 127.0.0.1` en voer in een tweede
terminal `node tests/browser.cjs` uit met een bestaande Playwright-installatie
op het Node-zoekpad en Chromium (optioneel via `CHROMIUM_PATH`).

Desktop- en Rust-controles:

```bash
cd src-tauri
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
cargo test --locked
cd ..
npm run tauri build -- --no-bundle
```

---

### Releaseprocedure

Controleer bij de domeinovergang na goedkeuring van de release de DNS-records
en de productiebuild. Stel bij **Settings → Pages** `ritradar24.nl` in met
GitHub Actions als bron. Controleer het certificaat voor beide hostnamen vóór
het afdwingen van HTTPS. Test ook `www` en de oude URL. Bij uitval: verwijder
het aangepaste domein in Pages, controleer de oude project-URL en voer zo
nodig de laatste geslaagde releaseworkflow opnieuw uit. Laat het verificatie-TXT
staan. Wijzig DNS uitsluitend met toestemming.

Merges naar `main` draaien uitsluitend CI (`build` en `desktop`) en publiceren
niets. Bij een expliciet geautoriseerde release:

1. Controleer dat `main` schoon is en alle tests, builds, dependency-audits,
   secret-scans en securityreviews slagen.
2. Synchroniseer het `0.y.z`-versienummer op een releasebranch in
   `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`,
   `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json` (`userAgent`) en
   `CHANGELOG.md`; merge via PR naar `main`.
3. Tag `v<versie>` op de geverifieerde `main`-commit en publiceer de GitHub
   Release (`gh release create v<versie>`). Dit start automatisch de GitHub
   Pages-deployment vanuit die exacte release.
4. Download het daadwerkelijke GitHub-tagarchief (`v<versie>.tar.gz`), bereken
   de echte SHA-256, werk `aur/PKGBUILD` en `aur/.SRCINFO`
   (`makepkg --printsrcinfo`) bij, verifieer met `makepkg`, commit de
   AUR-metadata naar GitHub en push naar `ssh://aur@aur.archlinux.org/taxi-prijs.git`.
5. **Herstelstrategie bij gedeeltelijke release:** mocht GitHub Pages wel zijn
   gedeployed maar de AUR-push falen (bijv. door netwerkonderbreking), verwijder
   of her-tag de gepubliceerde GitHub Release dan niet; herstel `aur/PKGBUILD`
   en `.SRCINFO` tegen hetzelfde gepubliceerde release-archief en push alsnog
   naar AUR zodat GitHub Release, GitHub Pages en AUR weer exact dezelfde
   versie voeren.

Zie [CHANGELOG.md](CHANGELOG.md) voor alle wijzigingen per versie en
[CONTRIBUTING.md](CONTRIBUTING.md) voor richtlijnen voor bijdragen.

---

### Licentie

Uitgebracht onder de MIT-licentie. Zie [LICENSE](LICENSE).  
Copyright (c) 2026 J.P. Ramackers.
