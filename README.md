# Smart Home Dashboard
*Version 4 of my smarthome dashboard* — **v1.1.0** (see [Changelog](#changelog))

This is being created to work on a raspberry pi, my current setup has a raspberry pi connected to a touchscreen screen.

## Repo layout
- [`Website/`](Website) — the dashboard (Next.js) that runs on the Pi. It is also the server the phone app talks to.
- [`app/`](app) — the SmartHomeApp phone app (Expo / React Native, Android). Recipes, shopping list and notes, pets, Home Assistant controls and a shopping widget, all synced live with the dashboard over the home Wi-Fi.

Start the dashboard with `sh runDev.sh` or `sh runProd.sh` from the repo root. For the app, run `npx expo start` from `app/`.

## Current Features
- Split Screen made in a 9:16 ratio.
- Dark and light themes.
- Top Infomation Screen
    - Fire danger - Today's and tomorrow's fire danger rating, with any Total Fire Ban or Catastrophic warning underneath in bold red (WA via Emergency WA; other states can be added as plugins, see below).
    - Time and date.
    - Weather - Temprature, wind and weathercodes (shown as icons like ☁️ and ☀️)
    - Smart area tabs to control what is shown in top half of screen.
- Bottom half
    - Interactive calander linked to a google account.
    - Shows all you google calander events.
    - Past days are shaded with faint diagonal lines and their events greyed out.
    - Allows the adding, editing and deleting of events.
- Top half
    - Pictures Tab - Shows slideshow of your pictures that are stored in the public/photos/ folder. Control the location and timeing of the slideshow in the .env folder.
    - Music Tab - For playing music, links to jellyfin server or a folder you decide to play music. Can then play this music on your device or a castable device that has been setup using Home Assistant.
    - Home Tab - Used to display and control your devices connected to your Home Assistant.
    - Notes Tab - Allows you to store and write notes, was initially meant to be intergrated with google keep but that is reserved for "Buisness Customers" only :(
    - Camera Tab - Intergrates with your cameras connected to Home Assistant and plays them for you to see. (Cannot verify as I do not have any)
    - Weather Tab - Uses location to give indepth weather for today and next week, including hour by hour weather.
    - Clock Tab - Tab that uses clock and also has timers, alarms and stopwatch.
    - Monitor Tab - Monitors the device that it is run on and the jellyfin server.
    - Jellyfin Tab - Info about jellyfin server including continue watching, recently added and allows to search and download movies, tvs and animes.
    - Recipes Tab - Tab used to store, add and cook using recipes. Syncs live with the phone app in [`app/`](app) over websocket, no manual refresh needed. Includes buttons to remove duplicate recipes and to wipe all server-synced recipes.
    - Settings Tab - Can control mutiple settings like locations and time related stuff.

### Fire danger setup and plugins
In Settings → Fire danger, pick your fire weather district and local government, or press **Find from location** to fill both in from your weather location. The rating and bans also show on the kiosk sleep screen and on the phone app's Home screen.

Fire danger sources are plugins in `Website/src/lib/fireDanger/`. The Western Australia one (`emergencyWA.ts`) reads Emergency WA's free public RSS feeds, so no account is needed. To add another state or agency, create one file implementing `FireDangerProvider` (see `types.ts`) and register it in `index.ts`. Harvest & vehicle movement bans aren't published in any WA feed, so they aren't shown yet.

### To be added
- Transport tab - Will connect to  public transport api.

### To Be fixed
- The music folder and photos folder do not worked when picked through the settings tab

## Getting Started
### Install on the Pi (one line)
On the Raspberry Pi (or any Linux machine), run:

```sh
curl -fsSL https://raw.githubusercontent.com/Flosse02/SmartHomeV4/main/install.sh | bash
```

It downloads the code to `~/SmartHomeV4`, installs Node.js if it's missing, builds the dashboard and asks whether to start it at boot (a `smarthome` systemd service) and open it full-screen at login. Run it again any time to update.

Then everything else is set up **on the dashboard**: open it, go to **Settings → Connections**, and add Home Assistant, Jellyfin, Radarr, Sonarr and Google Calendar. Each one has a link to where its key lives, a **Test** button and **Save**. Keys are kept on the Pi in `Website/data/config.json` (never sent to the screen or the phone). No `.env.local` needed; an existing one still works, and anything saved in Settings wins over it.

**Settings → Updates → Check for updates** compares this copy with GitHub and lists what's new; **Install** pulls it, installs packages, builds and restarts (when started by `install.sh`'s service or `runProd.sh`/`runDev.sh`). The phone app's Settings has the same check for both the app (new APK from Releases) and the dashboard.

### Setting Up the SmartHomeApp phone app
SmartHomeApp (in [`app/`](app)) is the phone app for this dashboard. It replaces the old SmartPan app, which is retired and no longer maintained. Currently it only works on Android, and only on the same Wi-Fi as the Pi.
1. Download the latest `.apk` from [Releases](https://github.com/Flosse02/SmartHomeV4/releases/latest) and open it on your phone (allow installing from unknown sources when asked). Or build it yourself from `app/`: `npm i`, then `npx expo run:android` with your phone connected.
2. In the app's Settings tab, enter the Pi's IP address and port (default `3000`); the dashboard shows the exact address under Settings → Phone app. The app checks that it can reach the address before saving it.
4. The app's Settings tab has buttons to open Home Assistant, Jellyfin, Radarr and Sonarr, and **Check for updates**.
3. Recipes, the shopping list, notes, pets and Home Assistant controls all sync live with the dashboard.

#### Building a release APK
Release builds are signed with a private keystore that is kept out of the repo (see `app/plugins/withReleaseSigning.js` for the `~/.gradle/gradle.properties` entries it needs). Without it, release builds fall back to the debug key.
1. Bump `version` in `app/app.json` (and add or raise `android.versionCode`, so phones see it as an update).
2. From `app/`: `npx expo prebuild --platform android`, then `cd android && ./gradlew assembleRelease`.
3. Attach `app/android/app/build/outputs/apk/release/app-release.apk` to a new GitHub release.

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
### Unreleased
- Setup from the dashboard: Settings → Connections (Home Assistant, Jellyfin, Radarr, Sonarr, Google Calendar) with Test buttons; no `.env.local` editing. One-line `install.sh`.
- Settings → Updates: check GitHub for a newer version and install it. Phone app: update check for the app and the dashboard, and buttons to open Home Assistant, Jellyfin, Radarr and Sonarr.
- Kitchen timers shared between the kiosk and the phone (rings on both; start from recipe steps in cooking mode).
- To-dos and repeating chores with people, on the kiosk's Notes tab and the phone's Lists tab.
- Fire danger alerts: pop-up on the kiosk and phone notifications for Total Fire Bans and Catastrophic days.

### 1.1.0
- Fire danger rating (today and tomorrow) and Total Fire Ban / Catastrophic warnings in the dashboard top bar, on the sleep screen and on the phone app's Home screen.
- Pluggable fire danger sources; Western Australia via Emergency WA's public feeds.
- Settings: searchable district and local government pickers, and a "Find from location" button (uses BoM fire weather district and ABS council boundaries).
- Top bar layout: fire danger on the left, time and date in the middle, weather on the right.
- Calendar: past days shaded with faint diagonal lines and greyed-out events.

### 1.0.0
- Dashboard and the SmartHomeApp phone app merged into one repo: recipes, shopping list, notes, pets, Home Assistant controls and bin reminders synced between the kiosk and the phone.
