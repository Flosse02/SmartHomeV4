# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Two projects in one repo (merged 2026-12-10, both histories kept):
- `Website/` — a Next.js dashboard designed to run on a Raspberry Pi driving a touchscreen in portrait orientation (9:16 split screen). It is also the server for the phone app. Most of this file is about it.
- `app/` — SmartHomeApp, the Expo (React Native) phone app that talks to `Website/` over the LAN. See `app/AGENTS.md`; it has its own `package.json`, so run its commands from `app/`.

The repo root just holds thin wrapper scripts for the dashboard.

## Commands

All commands run from `Website/` (the root `npm run dev`/`npm run prod` via `runDev.sh`/`runProd.sh` just `cd` in, `npm i`, open the browser, then delegate to these):

- `npm run dev` — start the dev server (`node server.js`, not `next dev` — see below)
- `npm run build` — `next build`
- `npm start` — production server (`NODE_ENV=production node server.js`)
- `npm run lint` — ESLint (flat config, `eslint-config-next` core-web-vitals + typescript)

There is no test suite in this repo and no documented verification process — treat the following as a recommended manual checklist, not an established convention: run `npm run dev` and exercise the changed feature in the browser at `http://localhost:3000`; for API route changes (recipes CRUD, settings) hit the route with `curl` directly; since there's no device-emulation preset checked into the repo, approximate the 9:16 portrait kiosk layout by narrowing the devtools viewport rather than relying on a documented tool.

Service config (Home Assistant, Jellyfin, Radarr/Sonarr, Google OAuth client) is entered in the dashboard (there's no separate Links section: tapping a service in Connections expands it, with an Open button when connected): Settings → Connections (`src/components/settings/SetupSections.tsx` → `/api/setup` → `data/config.json`, `src/lib/serverConfig.ts`). `env('NAME')` in `src/lib/env.ts` reads that file first, then `.env.local` (optional, still supported). Read it per request, never into a module-level constant, so saved changes apply without a restart (`restartHaBridge()` reconnects HA). NextAuth options are built per request (`authOptions()`) and `NEXTAUTH_SECRET` is generated on first use. Fresh installs: `install.sh` at the repo root (curl | bash: Node, clone, build, optional systemd service + kiosk autostart).

Updates: `src/lib/update.ts` / `/api/update` compares the checkout with GitHub's public API (cached 10 min) and finds the newest app release with an `.apk`; "Install" runs `git pull --ff-only`, `npm install` if the lockfile changed, `npm run build` in production, then exits with code 75. `runProd.sh`/`runDev.sh` and the systemd unit set `SMARTHOME_SUPERVISED=1` and restart on 75; keep that contract if you change how the server is started. It refuses when tracked files are edited locally. Runtime settings (music/photo location, theme, units, timezone) live in `Website/settings.json`, edited through the Settings tab or `src/lib/settings.ts`, not env vars.

`package.json` has no `engines` field pinning a Node/npm version — nothing in the repo enforces or documents a minimum. The server always binds to `0.0.0.0:3000`, hardcoded in `server.js` (not env-configurable); because it listens on every interface, the SmartHomeApp phone app and other LAN devices reach it at the Pi's LAN IP on port 3000 (see "Network scope" below).

## Architecture

### Custom server, not plain Next.js

`server.js` wraps Next in a raw `http` server so it can also run a `ws` `WebSocketServer` on the same port, upgrading connections at `/api/recipes/ws`. This is the live-sync channel for recipes (see below) — any change to how the server boots needs to preserve both the Next request handler and the WS upgrade path.

There's no explicit guard against duplicate `WebSocketServer` instances, but none is needed: `server.js` is the process entry point (`node server.js`), not a module Next compiles. Next's dev-mode Fast Refresh only hot-swaps compiled page/component modules through webpack — it never re-executes the top-level custom server script. `wss` and `global.wss` are created exactly once per process lifetime; a duplicate instance would only appear if the process itself were restarted, which is expected server-restart behavior, not a hot-reload bug.

### Network scope: home LAN only (decided 2026-12-10)

The dashboard only has to work on the home network. Remote access over the internet (Tailscale/VPN, Cloudflare Tunnel, port forwarding, a public domain) is out of scope, so don't add it or design for it. Two kinds of client matter:
- **The Pi's own kiosk browser** opens the dashboard by the Pi's LAN address (`runProd.sh`/`runDev.sh` use `hostname -I`), not localhost. Only Google sign-in for the calendar uses `http://localhost:3000/signin` (a popup), and the tokens it gets are saved on the server (`src/lib/googleAccount.ts`) for every address and device.
- **The SmartHomeApp phone app (`app/`) and other devices on the same Wi-Fi** connect to `http://<pi-lan-address>:3000`: REST calls to `/api/*` plus the WebSocket at `ws://<pi-lan-address>:3000/api/recipes/ws`. Keeping the phone app working is a hard requirement for any server or networking change.

What follows from that:
- Keep `server.js` bound to `0.0.0.0`. Binding to `127.0.0.1`, or putting a proxy in front, would cut off the phone unless the proxy still serves the LAN.
- The Pi has a fixed LAN IP, set up on the network side rather than in this repo, and the phone app targets that IP directly. Don't add service discovery or mDNS for the phone's sake: it isn't needed.
- Plain HTTP is accepted on the LAN. Android blocks cleartext HTTP by default from API 28 onward, so SmartHomeApp has to allow it; it does, via `usesCleartextTraffic` in its `app.json` (`expo-build-properties`). Moving the dashboard to HTTPS would also need a change on the phone side.
- The API routes have no authentication: anyone on the home Wi-Fi is trusted. The setup-changing routes (`/api/setup`, `/api/update` POST) and the timers/to-dos POSTs refuse cross-site browser requests (`src/lib/sameOrigin.ts`: JSON only, Host must be this machine (localhost, its IPs or hostname, against DNS rebinding), Origin must match Host; the phone sends no Origin). The older routes and the WS upgrade don't check yet: test with the phone before adding it there, and `/api/setup` only sends a saved key to the address it was saved for: changing a service's address requires typing its key again. If you ever add auth (for example a shared token on mutating routes and the WS upgrade), coordinate it with SmartHomeApp, which would have to send the token.
- Google OAuth (calendar) only accepts `localhost` or an HTTPS domain as a redirect URI, not a LAN IP. So calendar sign-in through NextAuth works from the Pi's own browser, not from other devices that open the dashboard by IP.

### Page shell

`src/app/page.tsx` renders a two-pane layout: `SmartArea` (top half) is a tab switcher between the feature pages in `src/views/` (Pictures/Slideshow, Music, Home, Notes, Camera, Solar, Weather, Clock, Monitor, Jellyfin, Pets, Recipes, Settings — full tab list and order in `TABS` in `src/components/SmartArea.tsx`), and `CalendarPanel` (bottom half, in `Default` layout) shows/edits Google Calendar events. Wrapping both is `KioskSleepMode` (`src/components/kiosk/`), which blanks the screen after an idle timeout and shows a clock/now-playing/calendar overlay instead — this is the kiosk behavior for the always-on touchscreen deployment.

The two-pane split is itself conditional on a Settings-driven layout choice, not a given. `settings.json`'s `layout` (`'Default' | 'Compact'`), `defaultTab` and `availablePages` (read in `page.tsx` and passed down to `SmartArea`) control three things at once: which tabs exist at all (`availablePages`, filtered against `TABS`; `Settings` and the current `mainPage` are always kept), which tab opens on load (`defaultTab`/`mainPage`), and whether `CalendarPanel` gets its own fixed bottom-half section. In `Compact` layout `page.tsx` drops the bottom-half section entirely (`.dashboard-root--compact`) and `SmartArea` instead injects `'Calendar'` as an extra tab right after the main tab, rendering `CalendarPanel` inline like any other tab content — so "the bottom half always shows the calendar" is only true in `Default` layout.

Within whichever layout is active, the occupied viewport is still fixed, not responsive: `.dashboard-root` locks to `height: 100vh` with no page-level scroll, and in `Default` layout `.top-half`/`.bottom-half` split it 50/50 via `flex: 1`. New feature pages should assume this fixed viewport rather than a normal scrolling desktop layout — individual panels that can overflow (queues, lists, recipe detail body, etc.) use `overflow-y: auto` locally instead of letting the page scroll. Touch target sizing in `globals.css` is inconsistent — some interactive elements use `min-width`/`min-height: 44px` (the common accessible-touch-target minimum), others `36px` or `48px` — there's no single enforced minimum; new components should default to 44px unless there's a specific reason not to.

### Storage: flat files, no database

- `Website/settings.json` — user settings, read/written via `src/lib/settings.ts` (`readSettings`/`writeSettings`, merged over `DEFAULTS`). Includes `bins` (user-defined bin-collection reminders: type, custom name, weekday, weekly/fortnightly/monthly frequency), edited in the Settings tab's "Bins" section; collection dates are computed by `src/lib/bins.ts` and shown by the calendar header/cells and the sleep overlay. The phone app reads `bins` from `/api/settings` and mirrors the date rules in its `src/features/home/bins.ts` — change both together.
- `Website/data/recipes.json` — recipe records, read/written directly with `fs.promises` inside the route handlers under `src/app/api/recipes/`.
- `Website/data/shopping-note.json` — the single synced shopping note/checklist (see below), read/written directly with `fs.promises` inside `src/app/api/shopping-note/route.ts`.
- `Website/data/pets.json` — pet care records (see below), read/written inside `src/app/api/pets/route.ts`. Also holds `appliedOps` (ids of recent phone actions, for de-duplicating resends); it's stripped from every response.
- `Website/data/notes.json` — sticky notes shared with the phone (see Notes below), via `src/app/api/notes/route.ts`.
- `Website/data/pet-files/` — uploaded pet photos/receipts (`/api/pets/files`).
- `Website/data/timers.json` — shared kitchen timers (see Timers below), via `src/app/api/timers/route.ts`.
- `Website/data/todos.json` — household to-dos/chores and the household's `people` (see To-dos below), via `src/app/api/todos/route.ts`. Also holds `appliedOps` (stripped from responses), like `pets.json`.
- The slideshow photo folder (`settings.photoLocation`, default `public/photos`; listed recursively, 4 levels, so a photo's `name` can be `2025/beach.jpg`; `photoPath()` in `src/lib/photos.ts` keeps reads inside the folder) — the phone adds `phone-*.jpg|png|webp` files at the top via `POST /api/photos`; only those can be deleted through the API. Saving a new folder broadcasts `photos_updated`; the Music and Pictures tabs stay mounted, so they also reload on `settings-changed`. Folder settings go through `cleanFolder()` (quotes, trailing slash, Windows paths on WSL).

Backups (`src/lib/backup.ts`, `/api/backup`, Settings → Backup and data): one JSON file with fixed entry names (`settings.json`, `data/*.json`, `data/pet-files/*`, `data/recipe-images/*`; keys/Google sign-in optional); restore writes only those names and saves the current state to `~/.smarthome-backups/before-restore` first, then broadcasts `restored` (kiosk reloads). `src/instrumentation.ts` starts a daily automatic backup into `settings.backupFolder` or `~/.smarthome-backups/auto` (newest 7). Backups hold keys, so downloading or restoring one with keys only works on the Pi itself (`fromThisMachine()`, using the socket address `server.js` puts in `x-smarthome-peer`; keep that line), and `checkBackupFolder()` refuses folders inside the dashboard, photo or music folder. The photo/music folders are settings any LAN device can change, so the routes serving them must stay limited to image/audio extensions. Add any new data file to `files()`/`FOLDERS` there.

`pets.json` and `notes.json` have extra durability: writes go through an in-process `locked()` promise queue (so two near-simultaneous POSTs can't interleave reads/writes) and are saved by writing a `.tmp` file then `fs.rename`-ing it over the real path, rather than `writeFile`-ing the target directly like `recipes.json`/`shopping-note.json` do. `src/lib/jsonStore.ts` packages that lock-and-rename pattern (`jsonStore(file, empty).update(fn)`) plus a `broadcast(msg)` helper; timers and to-dos use it. Any new persisted feature should at least follow the plain flat-file pattern; copy the lock-and-atomic-rename approach too if concurrent writes from multiple devices are plausible.

### Recipes: server-authoritative sync with the phone app

Recipes sync between this dashboard and the companion phone app, SmartHomeApp (`app/`, which replaced the retired [SmartPan](https://github.com/Flosse02/SmartPan) app). The Next server is the source of truth: every mutating route (`route.ts` POST/PUT/DELETE, plus `dedupe/` and `delete-all/`) writes `data/recipes.json` then calls a local `broadcast()` helper that pushes a typed message (`recipe_added`/`recipe_updated`/`recipe_deleted`) to every client on the `wss` WebSocket set on `global.wss` in `server.js`. Clients (the dashboard's `src/views/Recipes.tsx` and the phone app) apply these messages live instead of polling. `Recipe.source` (`'local' | 'server'`) distinguishes device-local-only recipes from ones synced through the server — preserve this distinction when touching recipe code, since `dedupe` and `delete-all` intentionally only ever operate on server data and rely on `broadcast` to tell other clients what was removed rather than introducing new message types.

`local`-only recipes are excluded from `dedupe`/`delete-all` by construction, not by an explicit filter: both routes only ever read and write `data/recipes.json`, and `source: 'local'` recipes are never written to that file in the first place (they live only in the phone app's own local storage). The exclusion is permanent for as long as a recipe stays local — the only way one is reachable by `dedupe`/`delete-all` is if it's synced to the server first, at which point its `source` becomes `'server'`. There's no reconciliation path today, and the code comments in `dedupe/route.ts`/`delete-all/route.ts` confirm this is intentional.

WS message schema (undocumented anywhere else — this is the de facto contract with the phone app in `app/`, so any shape change here must be made in its WS client in the same change):
- `recipe_added`: `{ type: 'recipe_added', recipe: Recipe }`
- `recipe_updated`: `{ type: 'recipe_updated', recipe: Recipe }`
- `recipe_deleted`: `{ type: 'recipe_deleted', id: string }`

### Shopping note: same sync pattern, single object instead of a list

The Notes tab (`src/views/Notes.tsx`) keeps its original sticky notes purely local (`localStorage`, untouched by sync) but also renders a permanent left-hand panel backed by `data/shopping-note.json` via `src/app/api/shopping-note/route.ts` (GET/PUT), broadcasting a `shopping_note_updated` message over the same `global.wss`/`/api/recipes/ws` socket used by Recipes — it's a generic app-wide channel despite the path name, not recipe-specific. The shopping panel is always a checklist (`ShoppingNote` in `src/app/types/shoppingNote.ts` is just `{ items: ShoppingItem[], updatedAt }`) — no note/text mode, unlike individual sticky notes (see below). Unlike recipes (a list of records with per-record add/update/delete), it's a single object; the whole object is replaced on every `PUT`, there's no per-item route.

`ShoppingItem` (`{ id, name, amount: number | null, unit, checked, recipeTitles: string[] }`) deliberately mirrors SmartPan's existing `ShoppingListItem` (`../shoppingList.ts` in that repo) field-for-field rather than using a simplified shape — that phone-side model is the mature one (it also feeds a home-screen widget and headless widget task), so the dashboard adapted to it instead of forcing a lossy flatten. `PUT` normalizes each item defensively (`normalizeItem` in the route) so a partial object still gets valid defaults, but a full round-trip from SmartPan should need no translation. This is the intended integration point for the phone app's shopping list, replacing whatever local-only implementation it has today.

Individual sticky notes each carry their own `mode: 'note' | 'checklist'` and can be freeform text or a per-note checklist, using the simpler `NoteChecklistItem` (`{ id, text, checked }`). Since 2026-12-06 they are stored on the server (`data/notes.json`, types in `src/lib/notes.ts`) and shared live with the phone app: `src/hooks/useNotes.ts` loads them, saves one whole note per change (debounced ~400 ms, so drags and typing don't spam), and broadcasts arrive as `notes_updated`. `POST /api/notes` takes `save { note }`, `delete { id }`, or a one-time `import { notes }` that moved each browser's old `localStorage['sticky-notes']` up (ignored once the file exists; the old value is kept as `sticky-notes-imported`). The selected colour stays per-browser.

WS message: `notes_updated`: `{ type: 'notes_updated', notes: StickyNote[] }`. Also `photos_updated` (`{ photos }`, slideshow folder changed) and `ha_update` (see Home Assistant).

WS message: `shopping_note_updated`: `{ type: 'shopping_note_updated', note: ShoppingNote }`

### Pets: care tracking, synced with the phone app

The Pets tab (`src/views/Pets.tsx` + `src/components/PetModals.tsx`, data fetched/mutated through `src/hooks/usePets.ts`) is a care tracker shared with the phone app: every successful POST broadcasts the whole db as `pets_updated` on `global.wss`, and `usePets` applies it live. The phone queues actions offline and sends each with an `opId`; the route skips an opId it has already applied (kept in `appliedOps`), and accepts client-chosen ids for new pets/care items/appointments/log entries so queued actions can refer to each other. The phone previews actions with a mirror of `apply()` (`src/features/pets/applyLocal.ts` in the app) — change both together. `src/lib/pets.ts` holds the shared `Pet`/`CareItem`/`Appointment`/`LogEntry` types plus pure date/status helpers (`dueDateOf`, `petStatus`, `nextBirthday`, `relativeDays`, etc.) imported by both the API route and the UI, so due-date/overdue logic is computed identically server- and client-side.

`src/app/api/pets/route.ts` is a single action-dispatch endpoint rather than REST-per-resource: GET returns the whole `PetsDb` (`{ pets, careItems, appointments, log }`); POST takes `{ action, ...payload }` (`savePet`, `deletePet`, `saveCareItem`, `deleteCareItem`, `saveAppointment`, `deleteAppointment`, `logEntry`, `saveLogEntry`, `deleteLogEntry`) and applies it via `apply()`, validating/cleaning input (`cleanPet`/`cleanCare`/`cleanAppt`) before writing. `logEntry` is the richest action: ticking off a repeating care item rolls its due date forward instead of deleting it, ticking off a one-off removes it, treatments can create/refresh a care item with a new interval, and it can consume (delete) the appointment it was logged against while booking the next one in the same call.

### Kitchen timers: server-held, ring on every device

`src/lib/timers.ts` (types, `timeLeft`/`isRinging`, `durationsIn` for "Bake 20–25 minutes" → 20 min buttons in cooking mode) is mirrored verbatim by the phone's `src/features/timers/types.ts`. `POST /api/timers` takes `start {id?, label?, durationMs}`, `pause`, `resume`, `add {ms}`, `cancel` (also "dismiss"); every reply and the `timers_updated` broadcast (`{ type, timers, now }`) carry the server clock so clients correct for their own. Kiosk: `hooks/useTimers.ts` (one module-level store), `components/KitchenTimers.tsx` (`TimerBar` chips + `TimerAlarm` mounted once in `page.tsx` above the sleep screen; `StepTimers` in cooking mode); the Clock tab's Timers section uses the same store. The phone schedules a local notification for each running timer (`timer-<id>`).

### To-dos and chores

`src/lib/todos.ts` holds the types and the pure `applyTodo` (one-offs tick to done; repeating chores roll `due` forward past today), mirrored verbatim by the phone's `src/features/todos/todos.ts` — change both together. `POST /api/todos` actions: `save {todo}`, `delete`, `complete {id, by}`, `reopen`, `clearDone`, `setPeople {people}`; optional `opId` is de-duplicated. Broadcast `todos_updated` (`{ type, db }`). The household (`people`) is set up from the to-do list itself, not Settings. Kiosk: `components/TodoPanel.tsx` in the Notes tab's left panel (Shopping | To-dos switch). Phone: Lists tab → To-dos, offline outbox in `TodosContext`; "who am I" is per phone.

### Setup guide and phone pairing

`components/SetupGuide.tsx` opens by itself on a fresh install (`!settings.setupDone && !settings.location`) and from Settings → Setup guide; each step calls `openSettings(section)` (`open-settings` event: `page.tsx` shows the Settings tab, `Settings.tsx` scrolls to `#settings-<section>`). Pairing: Settings → Phone app → Show QR code (`components/settings/PairQr.tsx`) encodes `http://<lan ip>:3000/pair`; `src/app/pair/page.tsx` (opened on the phone) links `intent://pair?host&port#Intent;scheme=smarthome;package=com.flosse.smarthome;S.browser_fallback_url=<apk>` using the Host the phone reached; the app's own scanner (`src/app/scan.tsx`, `expo-camera`, phone Settings → Scan QR code) reads the same code; the app's `src/app/pair.tsx` checks the address, asks, saves, then POSTs `/api/pair`, which broadcasts `phone_paired` so the QR closes. WS messages: `phone_paired` `{ type }`, `restored` `{ type }`.

### Weather warnings

`src/lib/weatherWarnings.ts` reads the Bureau of Meteorology's state RSS summary (`reg.bom.gov.au/fwo/IDZ000nn.warnings_<state>.xml`, cached 10 min on globalThis per the feed's ttl), drops marine warnings and decides `near` (title names the saved fire district, council or town, or is state-wide), `severe` and `alert` on the server, so kiosk and phone don't mirror rules; only the types are mirrored (`lib/weatherWarningTypes.ts` ↔ `app/src/features/home/weatherWarnings.ts`). State: `settings.weatherWarnings.state` (`''` = WA when the WA fire provider is set, or `'off'`). Kiosk: `components/WeatherWarnings.tsx` (`HazardSummary.tsx` = top bar line + pop-up with fire danger; `WarningAlert` pop-up dismissed per warning id, sleep line, Weather tab list). Phone: `WarningsCard` on Home; `checkWarningAlerts` in `fireTask.ts` notifies under the fire-alerts switch.

### Fire danger alerts

Kiosk: `FireAlert` in `components/FireDanger.tsx` pops up (above the sleep screen) for a Total Fire Ban today, one declared for tomorrow, or a Catastrophic day; dismissed per alert in localStorage. Phone: same rules in `app/src/features/fire/fireTask.ts` (`fireAlerts`) — change both together — sent once each as notifications, checked whenever the app reads the status and by an `expo-background-task` (~30 min, only when the phone can reach the dashboard).

### External integrations

Each lives behind its own `src/app/api/<service>/route.ts` proxy and/or a `src/hooks/use*` hook, configured via env vars:
- **Google Calendar** — NextAuth (`src/app/api/auth/[...nextauth]/options.ts`, Google provider only) supplies the OAuth access token used by `api/calendar`.
- **Home Assistant** (`HA_URL`/`HA_TOKEN`) — one server-side connection in `src/lib/haBridge.ts`: a WebSocket to HA with a live cache of lights/media players/cameras/people plus the Sigenergy solar sensors (`sensor.sigen_*`, `src/lib/solar.ts`), pushed to every client as `ha_update`. Routes: `GET /api/ha/devices` (snapshot), `POST /api/ha/service` (allow-listed services only, each field validated, entity must be known), `GET /api/ha/camera/<id>` (snapshot), `GET /api/ha/art/<id>` (album art). The kiosk uses it through `src/hooks/useHa.ts` (shared state over `src/lib/appSocket.ts`); `useSmartHome`, `useSolar` and `useDevices` are built on it. The phone app uses the same routes.
- **Jellyfin** — media library, playback and continue-watching data (`api/jellyfin`, `api/jellyfin-pi`). The music player goes through `api/jellyfin/items` (allow-listed query params), `api/jellyfin/image/<id>`, `api/jellyfin/audio/<id>` (stream proxy, Range passed through) and `api/jellyfin/cast` (builds the keyed stream URL server-side and hands it to HA `play_media`).
- **Config for the browser** — `GET /api/config` returns which integrations are configured and the plain Home Assistant/Radarr/Sonarr URLs for the Settings links, never a key.
- **Radarr/Sonarr** — movie/TV search & download requests from the Jellyfin tab (`api/radarr`, `api/sonarr`).
- **Weather** — `api/weather`.
- **Fire danger** — `GET /api/fire-danger` (provider-neutral `FireDangerStatus`: today/tomorrow rating, today's bans incl. a Catastrophic warning, tomorrow's declared bans) and `GET /api/fire-danger/areas` (district/council lists for Settings). Providers are plugins in `src/lib/fireDanger/`: one file each implementing `FireDangerProvider` (`types.ts`), registered in `index.ts`. The only one today is `emergencyWA.ts`, which reads Emergency WA's public RSS feeds (no key). Their terms allow one request per feed per 5 minutes, so feeds are cached 5 min on `globalThis` — keep that. Those feeds carry district/council names but no coordinates, so the area is saved in Settings (`settings.fireDanger`). Providers may implement optional `locate(lat, lon)`: the Settings "Find from location" button (`GET /api/fire-danger/locate`, fills both dropdowns) does a point-in-polygon lookup against `src/lib/fireDanger/data/wa-fire-districts.json` (BoM IDM00007) and `wa-councils.json` (ABS LGA 2026), both free downloads, generated by `Website/scripts/build-wa-fire-areas.py` — re-run it if DFES changes districts or the ABS updates council boundaries. ABS council names are bare ("Mundaring") and are mapped to `WA_COUNCILS` in `emergencyWA.ts`. Harvest & vehicle movement bans exist in the type but no WA feed supplies them. Shown in the top bar (left of the clock, `src/components/HazardSummary.tsx`) and the sleep overlay (`src/components/FireDanger.tsx`), and on the phone's Home screen (`FireDangerCard`); the phone mirrors `FireDangerStatus` in `app/src/features/home/fireDanger.ts` — change both together.

**Secrets stay on the server.** Next.js copies any `NEXT_PUBLIC_*` variable that browser code mentions into the page bundle, so no component or hook may read service URLs or keys from `process.env`. Server code reads them through `env('NAME')` in `src/lib/env.ts`, which tries `NAME` then the legacy `NEXT_PUBLIC_NAME` (so an un-renamed `.env.local` still works); renaming the `.env.local` entries to drop `NEXT_PUBLIC_` is recommended. Until 2026-12-06 the HA token and Jellyfin key were read in client code and shipped to every browser; a production build was checked afterwards and contains none of the secret values.

### Conventions

- Import alias `@/*` → `Website/src/*`.
- Feature UI (the SmartArea tabs) goes in `src/views/<Feature>.tsx`; shared widgets go in `src/components/`. Don't name a folder `src/views/`: Next treats it as the Pages Router and builds every file as a standalone route, which broke `next build` until the tabs moved to `src/views/` (2026-12-10).

There's no CI (no `.github/workflows` or other pipeline config) and no branch naming convention — commits go straight to `main`. Commit messages loosely follow a `<type>: <description>` shape (`feat:`, `doc:`, occasionally `Feat:`/`WIP:`) but it isn't enforced — capitalization and tense are inconsistent across history.

### Issues found and fixed during audit (2026-07-17)

- **`src/views/Recipes.tsx` linked the wrong field.** The "View original ↗" link rendered `<a href={recipe.source}>`, but `recipe.source` is the sync-origin discriminator (`'local' | 'server'`), not a URL. Fixed to use `recipe.url`, the field actually captured on import.
- **`useSmartHome.ts` and `useDevices.ts` duplicated Home Assistant plumbing.** Both hooks independently redeclared `HA_URL`/`HA_TOKEN` from env and reimplemented the authenticated-fetch-to-HA pattern. Extracted the shared constants and a generic `haFetch()` helper into `src/lib/homeAssistant.ts`; both hooks now import from there. (Superseded 2026-12-06: both now go through the server-side HA bridge and `homeAssistant.ts` is gone.) `useSmartHome.ts`'s `classifyDevice`/`toDevice` and `useDevices.ts`'s music-playback logic stayed put since they're genuinely different per-tab concerns, not duplication.