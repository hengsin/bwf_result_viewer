# BWF Match Schedule

A TypeScript/React web app that fetches BWF (Badminton World Federation) tournament schedules or pages and re-renders match times in **your local browser timezone**.

BWF tournament match schedule pages (for example `https://bwfworldtour.bwfbadminton.com/tournament/5273/hylo-open-2026/results/2026-10-29`) display times in the **venue/stadium timezone** rather than the visitor's local timezone.

## Features

- **URL input & query parameter support** – enter any HTTP(S) BWF results URL ending with a `YYYY-MM-DD` date, pass `?url=...` in the browser query string, or pass an initial URL on startup via CLI (`--url` / positional arg) or `BWF_INPUT_URL` (starts empty if omitted).
- **Week-based tournament directory** – automatically fetches the BWF Extranet yearly tournament calendar and lists the selected week's tournaments (with dates, city/country, and category) in a collapsible list for one-click loading. A week selector offers the current week plus the previous 51 weeks.
- **Current-week date selector** – Monday–Sunday date strip for the current week (highlighting today) that updates the trailing `YYYY-MM-DD` date on the active results URL and reloads the schedule.
- **Automatic & manual source timezone handling** – infers the tournament's source timezone from match UTC offsets (`matchTime` vs `matchTimeUtc`) and tournament metadata (falling back to `Europe/Berlin`), with a manual IANA timezone input and datalist of common zones.
- **Live schedule estimates & court view** – groups matches by court with a sticky court navigation sidebar, displays live scores, match statuses, and estimated remaining minutes (`~Nm left`) for in-progress matches, and adjusts downstream court start times (`Est. · was ...`) when a live match is running.
- **Schedule filtering** – filter matches by **In progress only** or by **Country** (with live and total match counts).
- **Pinned matches & start alerts** – pin matches (persisted in `localStorage`) to track upcoming status in the sidebar and receive persistent in-app toast notifications, optional Web Audio sound alerts, and optional browser `Notification` alerts when a pinned first match is within 10 minutes of starting or when the preceding match on court finishes.
- **Player profile hovercards** – hover or focus any player name to view their BWF bio (age, playing hand, height, residence/birthplace, prize money) and current/career-high world ranking, with a link to their official `bwfbadminton.com` profile.
- **Auto refresh & manual refresh** – configurable auto-refresh (enabled by default at 60s, selectable across 30s / 1m / 5m / 15m / 30m / 1h) with a live countdown, plus **Refresh** / **Refresh now** buttons.
- **Theme switcher** – Light, Dark, and System (`light` / `dark` / `system`) preference persisted in `localStorage`.

## How it works

- **Tournament schedule mode**: When the URL matches `/tournament/<id>/<slug>/...`, the app queries the BWF Extranet JSON API directly (no proxy required, as BWF reflects any `Origin`):
  - `GET https://extranet-lv.bwfbadminton.com/api/match-center/vue-tournament-detail?tmtId=<id>`
  - `GET https://extranet-lv.bwfbadminton.com/api/tournaments/day-matches?tournamentCode=<code>&date=<yyyy-mm-dd>&order=2&court=0`
  - Player hovercards also query `vue-player-bio`, `vue-player-ranking-events`, `vue-player-ranking-current`, and `vue-player-ranking-highest` directly.
- **Calendar discovery**: Fetches `GET https://extranet-lv.bwfbadminton.com/api/vue-grouped-year-tournaments?year=<year>` directly, tags every event with its ISO week, and shows the events for the selected week (current week plus the previous 51). When a week crosses a year boundary, both calendar years are fetched.
- **HTML fallback mode**: For non-tournament URLs, fetches the page HTML directly in Electron (via session-level CORS headers), the Chrome extension (`host_permissions`), and Android (`CapacitorHttp`), or through the Vite dev/preview proxy on web (`/proxy/bwfworldtour/...`, `/proxy/bwfbadminton/...`, `/proxy/match-centre/...`) and converts time strings (`YYYY-MM-DD HH:MM(:SS)` and `HH:MM AM/PM`) in text nodes to the local timezone.
- **Cloudflare-compatible web fallback proxy**: Because BWF HTML hosts sit behind Cloudflare bot management and do not send CORS headers, `vite.config.ts` proxies those fallback routes using `curl` under the hood for the web dev/preview server.

## Run

```bash
npm install
npm run dev
```

Optionally pass an initial BWF page URL as a command line argument (starts empty if omitted):

```bash
npm run dev -- https://bwfworldtour.bwfbadminton.com/tournament/5273/hylo-open-2026/results/2026-10-29
```

You can also run `npm run build` (`tsc -b && vite build`), `npm run preview`, or `npm run lint` (`oxlint`).

## Chrome Extension (Manifest V3)

Build the standalone Chrome Extension (opens in a full browser tab, no local server required; clicking the icon while on a `bwfbadminton.com` tournament or schedule page automatically loads that URL):

```bash
npm run build:extension
npm run build:extension:zip # outputs bwf-match-schedule-chrome-extension-<version>.zip
```

Load `dist-extension/` as an unpacked extension in `chrome://extensions` (enable **Developer mode** → **Load unpacked**).

## Android App (Capacitor)

The same bundle also runs as a native Android app via [Capacitor](https://capacitorjs.com/). The WebView loads `dist/`. BWF Extranet JSON requests (tournament list, schedules, player profiles) use the WebView's own `fetch`, because that API reflects any `Origin` and Cloudflare can reject Capacitor's native `HttpURLConnection` client with HTTP 403. Non-JSON BWF pages, which do not send CORS headers, still go through Capacitor's native HTTP layer (`CapacitorHttp` → OkHttp). Because Chromium strips `User-Agent` set from JavaScript on GET requests, `capacitor.config.json` sets `android.overrideUserAgent` so the WebView (and therefore every request) sends a browser UA; without it, BWF responds with HTTP 403. External links (player profiles, BWF pages) open in the system browser.

Requirements: JDK 21 and the Android SDK (`ANDROID_HOME` set, platform 35 and build-tools 35 installed).

```bash
npm run build:android         # type-check, bundle, and sync into android/
npm run build:android:apk     # same, then build a debug APK with Gradle
npm run build:android:release # same, then build an unsigned release APK
npm run android:open          # open the native project in Android Studio
npm run icons:android         # regenerate launcher icons/splash from public/favicon.svg
```

The debug APK is written to `android/app/build/outputs/apk/debug/bwf-match-schedule-<version>-debug.apk` (`adb install -r android/app/build/outputs/apk/debug/bwf-match-schedule-<version>-debug.apk`). `versionName` and `versionCode` in `android/app/build.gradle` are synced from `package.json` on every build.

The release build has no `signingConfig`, so Gradle emits `android/app/build/outputs/apk/release/bwf-match-schedule-<version>-release-unsigned.apk` for manual signing, for example:

```bash
~/Android/Sdk/build-tools/35.0.0/apksigner sign \
  --ks release.jks --ks-key-alias <alias> \
  --out bwf-match-schedule-<version>.apk \
  android/app/build/outputs/apk/release/bwf-match-schedule-<version>-release-unsigned.apk
```

Notes:

- `capacitor.config.json` is JSON rather than `capacitor.config.ts` because `@capacitor/cli`'s TypeScript config loader is incompatible with the TypeScript 7 compiler used here.
- The app requests no special Android permissions beyond `INTERNET`; all BWF traffic is HTTPS.

## Standalone Desktop App (Electron)

Run the desktop app locally or build portable packages for Linux (`AppImage`, `tar.gz`), Windows (`portable`), and macOS (`zip`, `dmg`):

```bash
npm run desktop:dev
npm run build:desktop        # builds for current OS
npm run build:desktop:linux  # Linux AppImage + tar.gz
npm run build:desktop:win    # Windows portable .exe
npm run build:desktop:mac     # macOS arm64 zip + dmg (requires macOS)
npm run build:desktop:mac:zip # macOS arm64 zip only (works on Linux/macOS)
```

Packaged binaries are written to `dist-desktop/`.

## Test

A headless-Chrome (`puppeteer-core`) smoke script is available (expects the app running on `http://127.0.0.1:5199/`):

```bash
node scripts/smoke.cjs
```

## Disclaimer

This is an independent, unofficial fan project and is not affiliated with, endorsed, or sponsored by the Badminton World Federation (BWF).
