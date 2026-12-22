# Smart Home Dashboard
*Version 4 of my smarthome dashboard* — **v1.2.0** (see [Changelog](#changelog))

This is being created to work on a raspberry pi, my current setup has a raspberry pi connected to a touchscreen screen.

## Repo layout
- [`Website/`](Website) — the dashboard (Next.js) that runs on the Pi. It is also the server the phone app talks to.
- [`app/`](app) — the SmartHomeApp phone app (Expo / React Native, Android). Recipes, shopping list, notes, to-dos, kitchen timers, pets, Home Assistant controls and a shopping widget, all synced live with the dashboard over the home Wi-Fi.

Start the dashboard with `sh runDev.sh` or `sh runProd.sh` from the repo root. For the app, run `npx expo start` from `app/`.

## Current Features
- Split Screen made in a 9:16 ratio.
- Dark and light themes.
- Setup guide on first start, and connections, backups and updates all handled from Settings.
- Kitchen timers that ring on the kiosk and the phone.
- Pop-ups for Total Fire Bans, Catastrophic fire days and severe weather warnings near you.
- Top Infomation Screen
    - Fire danger and weather warnings - Today's and tomorrow's fire danger rating, any Total Fire Ban and any weather warning near you, on one or two short lines. Tap for the details. (Fire danger is WA only for now, via Emergency WA; other states can be added as plugins, see below.)
    - Time and date.
    - Weather - Temprature, wind and weathercodes (shown as icons like ☁️ and ☀️)
    - Smart area tabs to control what is shown in top half of screen.
- Bottom half
    - Interactive calander linked to a google account.
    - Shows all you google calander events.
    - Past days are shaded with faint diagonal lines and their events greyed out.
    - Allows the adding, editing and deleting of events.
- Top half
    - Pictures Tab - Slideshow of the photos in the folder chosen in Settings → Media (subfolders included; empty means `Website/public/photos/`). Photos sent from the phone are added too.
    - Music Tab - For playing music, links to jellyfin server or a folder you decide to play music. Can then play this music on your device or a castable device that has been setup using Home Assistant.
    - Home Tab - Used to display and control your devices connected to your Home Assistant.
    - Notes Tab - Allows you to store and write notes, was initially meant to be intergrated with google keep but that is reserved for "Buisness Customers" only :( Also has the shared shopping list, and to-dos and repeating chores for the household. All synced with the phone app.
    - Camera Tab - Intergrates with your cameras connected to Home Assistant and plays them for you to see. (Cannot verify as I do not have any)
    - Weather Tab - Uses location to give indepth weather for today and next week, including hour by hour weather, with current Bureau of Meteorology warnings at the top.
    - Clock Tab - Tab that uses clock and also has timers, alarms and stopwatch. Timers are shared with the phone app.
    - Monitor Tab - Monitors the device that it is run on and the jellyfin server.
    - Jellyfin Tab - Info about jellyfin server including continue watching, recently added and allows to search and download movies, tvs and animes.
    - Recipes Tab - Tab used to store, add and cook using recipes. Syncs live with the phone app in [`app/`](app) over websocket, no manual refresh needed. Includes buttons to remove duplicate recipes and to wipe all server-synced recipes.
    - Pets Tab - Tracks care, vet appointments, treatments and history for your pets, with photos and receipts. Synced with the phone app.
    - Settings Tab - Connections, phone pairing, backups, updates, bin days, and settings like location, units and theme.

### Weather warnings
Bureau of Meteorology warnings for your location, anywhere in Australia. There's nothing extra to set up: the state and districts are worked out from the location in Settings → Location / Time (turn warnings off in Settings → Weather). Marine-only warnings are left out. Ones that name your forecast district, fire weather district, council (WA), town or capital city, or cover the whole state, count as "near you": they show in the top bar and on the sleep screen, and severe ones (severe storms or weather, cyclones, moderate or major floods, heatwaves, fire weather) pop up on the kiosk and notify the phone (same switch as fire alerts). Flood warnings name rivers rather than districts, so they usually show in the Weather tab under "Elsewhere": check the Bureau's site if you live near a river, and in any emergency.

### Fire danger setup and plugins
In Settings → Fire danger, pick your fire weather district and local government, or press **Find from location** to fill both in from your weather location. The rating and bans also show on the kiosk sleep screen and on the phone app's Home screen.

Fire danger sources are plugins in `Website/src/lib/fireDanger/`. The Western Australia one (`emergencyWA.ts`) reads Emergency WA's free public RSS feeds, so no account is needed. To add another state or agency, create one file implementing `FireDangerProvider` (see `types.ts`) and register it in `index.ts`. Harvest & vehicle movement bans aren't published in any WA feed, so they aren't shown yet.

### To be added
- Transport tab - Will connect to  public transport api.

## Getting Started
### Install on the Pi (one line)
On the Raspberry Pi (or any Linux machine), run:

```sh
curl -fsSL https://raw.githubusercontent.com/Flosse02/SmartHomeV4/main/install.sh | bash
```

It downloads the code to `~/SmartHomeV4`, installs Node.js if it's missing, builds the dashboard and asks whether to start it at boot (a `smarthome` systemd service) and open it full-screen at login. Run it again any time to update.

Then everything else is set up **on the dashboard**. A fresh install opens a **setup guide** (location, connections, calendar, fire area, bins, photo and music folders, phone); it can be reopened from Settings → **Setup guide**. Or go straight to **Settings → Connections**, and add Home Assistant, Jellyfin, Radarr, Sonarr and Google Calendar. Each one has a link to where its key lives, a **Test** button and **Save**. Keys are kept on the Pi in `Website/data/config.json` (never sent to the screen or the phone). No `.env.local` needed; an existing one still works, and anything saved in Settings wins over it.

Tap a service in Connections to set it up, change it or open it.

**Settings → Backup and data**: **Download** saves everything (settings, recipes, shopping list, notes, to-dos, pets with photos and receipts, and, if ticked, the connection keys and Google sign-in) as one file; **Restore from file** loads one, on this or a new Pi (what was there is saved first). A backup with keys can only be downloaded or restored on the Pi's own screen. A backup is also made every day (newest 7 kept) in `~/.smarthome-backups/auto`, or in the **Backup folder** you pick, such as a USB stick, so it survives the SD card failing.

**Settings → Updates → Check for updates** compares this copy with GitHub and lists what's new; **Install** pulls it, installs packages, builds and restarts (when started by `install.sh`'s service or `runProd.sh`/`runDev.sh`). The phone app's Settings has the same check for both the app (new APK from Releases) and the dashboard.

### Setting Up the SmartHomeApp phone app
SmartHomeApp (in [`app/`](app)) is the phone app for this dashboard. It replaces the old SmartPan app, which is retired and no longer maintained. Currently it only works on Android, and only on the same Wi-Fi as the Pi.
1. Download the latest `.apk` from [Releases](https://github.com/Flosse02/SmartHomeV4/releases/latest) and open it on your phone (allow installing from unknown sources when asked). Or build it yourself from `app/`: `npm i`, then `npx expo run:android` with your phone connected.
2. Connect it: on the dashboard, Settings → Phone app → **Show QR code**, and scan it with the phone's camera (on the home Wi-Fi), or from the app: Settings → **Scan QR code**. The page that opens has the app download if it isn't installed yet, and **Open in SmartHome app**, which fills in the address and asks before connecting. Or type the Pi's IP address and port (default `3000`) in the app's Settings → Dashboard server.
3. Recipes, the shopping list, notes, to-dos, timers, pets and Home Assistant controls all sync live with the dashboard.
4. The app's Home screen shows the weather, any weather warnings near home, fire danger, the next bin day, pets due, the shopping count, kitchen timers and quick device controls. Recipes have their own tab (they're no longer on Home).
5. The app's Settings tab has buttons to open Home Assistant, Jellyfin, Radarr and Sonarr, and **Check for updates**.

#### Building a release APK
Release builds are signed with a private keystore that is kept out of the repo (see `app/plugins/withReleaseSigning.js` for the `~/.gradle/gradle.properties` entries it needs). Without it, release builds fall back to the debug key.
1. Bump `version` in `app/app.json` (and raise `android.versionCode`, so phones see it as an update), and match it in `app/package.json` and `Website/package.json`.
2. From `app/`: `npx expo prebuild --platform android`, then `cd android && ./gradlew assembleRelease`.
3. Attach `app/android/app/build/outputs/apk/release/app-release.apk` to a new GitHub release tagged `app-v<version>` (the update check reads the version from the tag).

### Setting Up Google Calendar
Google only lets an app read your calendar through an "OAuth client" you make (free) in Google Cloud. Then paste its Client ID and Client Secret into **Settings → Connections → Google Calendar** and sign in from the Pi's own screen.

1. Go to [https://console.cloud.google.com](https://console.cloud.google.com) and create a new project.
2. In the navigation menu, go to **APIs & Services** → **Enable APIs & Services**.
3. Search for **Google Calendar API**, select it, and click **Enable**.
4. Go back to **APIs & Services** → **Credentials**.
5. Click **+ Create Credentials** → **OAuth Client ID**.
6. Set **Application Type** to **Web application** and give it a name.
7. Under **Authorised redirect URIs**, add `http://localhost:3000/api/auth/callback/google`.
8. Click **Create** and copy the **Client ID** and **Client Secret** into **Settings → Connections → Google Calendar** on the dashboard, then **Save**.
9. Go to **APIs & Services** → **OAuth consent screen** and press **Publish app** ("In production"). While it's left in "Testing", Google signs you out every 7 days. Google will warn that the app is unverified when you sign in: that's expected for your own app (Advanced → continue).

### Production
To run using the production server: `npm run prod`

When using WSL it wont automatically open the browser so simply open [http://localhost:3000](http://localhost:3000) to see the result.

### Development
To run using development server: `npm run dev`

When using WSL it wont automatically open the browser so simply open [http://localhost:3000](http://localhost:3000) to see the result.

## Changelog
### 1.2.0
- Setup from the dashboard: Settings → Connections (Home Assistant, Jellyfin, Radarr, Sonarr, Google Calendar) with Test buttons; no `.env.local` editing. One-line `install.sh`.
- Settings → Updates: check GitHub for a newer version and install it. Phone app: update check for the app and the dashboard, and buttons to open Home Assistant, Jellyfin, Radarr and Sonarr.
- Kitchen timers shared between the kiosk and the phone (rings on both; start from recipe steps in cooking mode).
- To-dos and repeating chores with people, on the kiosk's Notes tab and the phone's Lists tab.
- Fire danger alerts: pop-up on the kiosk and phone notifications for Total Fire Bans and Catastrophic days.
- Weather warnings from the Bureau of Meteorology: top bar, Weather tab, sleep screen, phone Home card; severe ones near home pop up and notify the phone. Worked out from your saved location.
- First-run setup guide on the kiosk.
- Connect the phone by QR code (Settings → Phone app → Show QR code), scanned with the camera or from the app's own Settings.
- Top bar: fire danger and warnings on one or two short lines; tap for the details.
- Backup and restore in Settings, plus a daily automatic backup. Backups with keys only download or restore on the Pi itself.
- Security: settings, timers and to-dos refuse requests from other websites, a saved key is only sent to the address it was saved for, and the music folder only serves audio files.
- Fixed: photo and music folders chosen in Settings now apply straight away (no reload), photos in subfolders are found, and Windows-style paths are accepted on WSL.
- Settings: the Links section is gone; tap a service in Connections to change or open it.
- Phone app: recipes removed from the Home screen.
- Phone app: recipe import no longer uses the Spoonacular service; it reads the recipe data in the page itself.

### 1.1.0
- Fire danger rating (today and tomorrow) and Total Fire Ban / Catastrophic warnings in the dashboard top bar, on the sleep screen and on the phone app's Home screen.
- Pluggable fire danger sources; Western Australia via Emergency WA's public feeds.
- Settings: searchable district and local government pickers, and a "Find from location" button (uses BoM fire weather district and ABS council boundaries).
- Top bar layout: fire danger on the left, time and date in the middle, weather on the right.
- Calendar: past days shaded with faint diagonal lines and greyed-out events.

### 1.0.0
- Dashboard and the SmartHomeApp phone app merged into one repo: recipes, shopping list, notes, pets, Home Assistant controls and bin reminders synced between the kiosk and the phone.
