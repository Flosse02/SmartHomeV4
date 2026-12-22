#!/usr/bin/env bash
# SmartHome dashboard installer. On the Raspberry Pi (or any Linux box):
#
#   curl -fsSL https://raw.githubusercontent.com/Flosse02/SmartHomeV4/main/install.sh | bash
#
# Gets the code (or updates it), installs Node.js if it's missing or too old, builds
# the dashboard and, if you say yes, starts it at boot and opens it full-screen on
# this screen. Everything else (Home Assistant, Jellyfin, calendar, bins, fire area…)
# is set up afterwards on the dashboard itself: Settings → Connections.
# Safe to run again: it updates the copy that's there.
set -euo pipefail

REPO_URL="${SMARTHOME_REPO:-https://github.com/Flosse02/SmartHomeV4.git}"
DIR="${SMARTHOME_DIR:-$HOME/SmartHomeV4}"
NODE_MAJOR=22
MIN_NODE=20

say()  { printf '\n\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*"; }
# Questions read from the terminal, so this works when piped from curl.
ask() {
  local reply
  if [ -r /dev/tty ]; then read -r -p "$1 [Y/n] " reply < /dev/tty || reply=""; else reply="y"; fi
  [[ -z "$reply" || "$reply" =~ ^[Yy] ]]
}
have() { command -v "$1" >/dev/null 2>&1; }
SUDO=""; [ "$(id -u)" -ne 0 ] && SUDO="sudo"

# ── git ──────────────────────────────────────────────────────────────────────
if ! have git; then
  say "Installing git"
  if have apt-get; then $SUDO apt-get update -qq && $SUDO apt-get install -y -qq git
  else warn "Please install git, then run this again."; exit 1; fi
fi

# ── Node.js ──────────────────────────────────────────────────────────────────
node_ok() { have node && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge "$MIN_NODE" ]; }
if ! node_ok; then
  if have apt-get && ask "Node.js $MIN_NODE or newer is needed. Install Node.js $NODE_MAJOR now (needs sudo)?"; then
    say "Installing Node.js $NODE_MAJOR"
    $SUDO apt-get update -qq
    $SUDO apt-get install -y -qq ca-certificates curl gnupg
    $SUDO mkdir -p /etc/apt/keyrings
    curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | $SUDO gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
    echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_$NODE_MAJOR.x nodistro main" | $SUDO tee /etc/apt/sources.list.d/nodesource.list >/dev/null
    $SUDO apt-get update -qq && $SUDO apt-get install -y -qq nodejs
  else
    warn "Install Node.js $MIN_NODE or newer (https://nodejs.org), then run this again."; exit 1
  fi
fi
say "Node.js $(node -v)"

# ── Code ─────────────────────────────────────────────────────────────────────
if [ -d "$DIR/.git" ]; then
  say "Updating $DIR"
  # Your settings and data (settings.json, data/) were tracked by older versions: keep a copy,
  # let the pull through, then put them back (same as Settings → Updates does).
  BACKUP="$HOME/.smarthome-backups/$(date +%Y%m%d-%H%M%S)"
  mapfile -t DATA < <(git -C "$DIR" ls-files --full-name -- Website/settings.json Website/data)
  if [ "${#DATA[@]}" -gt 0 ]; then
    for f in "${DATA[@]}"; do
      [ -f "$DIR/$f" ] && mkdir -p "$BACKUP/$(dirname "$f")" && cp -p "$DIR/$f" "$BACKUP/$f"
    done
    git -C "$DIR" checkout -- "${DATA[@]}"
  fi
  git -C "$DIR" pull --ff-only || { [ -d "$BACKUP" ] && cp -rp "$BACKUP/." "$DIR/"; exit 1; }
  [ -d "$BACKUP" ] && cp -rp "$BACKUP/." "$DIR/" && echo "Your data is back in place (a copy is in $BACKUP)"
else
  say "Downloading to $DIR"
  git clone --depth 50 "$REPO_URL" "$DIR"
fi

# ── Build ────────────────────────────────────────────────────────────────────
cd "$DIR/Website"
say "Installing packages (a few minutes on a Pi)"
npm ci --no-audit --no-fund
say "Building the dashboard"
npm run build

LAN_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
URL="http://${LAN_IP:-localhost}:3000/"

# ── Start at boot ────────────────────────────────────────────────────────────
SERVICE=/etc/systemd/system/smarthome.service
if have systemctl && ask "Start the dashboard automatically when this machine boots?"; then
  say "Setting up the smarthome service"
  $SUDO tee "$SERVICE" >/dev/null <<EOF
[Unit]
Description=SmartHome dashboard
After=network-online.target
Wants=network-online.target

[Service]
User=$USER
WorkingDirectory=$DIR/Website
Environment=NODE_ENV=production
# Lets Settings → "Check for updates" restart it after installing an update.
Environment=SMARTHOME_SUPERVISED=1
ExecStart=$(command -v node) server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF
  $SUDO systemctl daemon-reload
  $SUDO systemctl enable --now smarthome.service
  STARTED=1
else
  STARTED=0
fi

# ── Kiosk browser ────────────────────────────────────────────────────────────
BROWSER=""
for b in chromium-browser chromium google-chrome; do have "$b" && { BROWSER="$b"; break; }; done
if [ -n "$BROWSER" ] && ask "Open the dashboard full-screen on this screen when you log in?"; then
  mkdir -p "$HOME/.config/autostart"
  # The LAN address is looked up at login (CLAUDE.md "Network scope": the kiosk opens it by IP).
  cat > "$HOME/.config/autostart/smarthome-kiosk.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=SmartHome kiosk
Exec=sh -c 'sleep 8; $BROWSER --kiosk --noerrdialogs --disable-infobars --check-for-update-interval=31536000 "http://\$(hostname -I | cut -d" " -f1):3000/"'
X-GNOME-Autostart-enabled=true
EOF
  say "Kiosk browser will open at login ($BROWSER)"
fi

say "Done"
if [ "$STARTED" = 1 ]; then
  echo "The dashboard is running at $URL"
else
  echo "Start it with:  cd $DIR && bash runProd.sh"
fi
cat <<EOF

Next steps, all on the dashboard:
  1. Open $URL and go to Settings → Connections.
  2. Add Home Assistant, Jellyfin, Radarr/Sonarr and Google Calendar (each has a Test button
     and a link to where its key lives).
  3. On your phone, install the SmartHome app (Settings → Phone app has the download)
     and enter ${LAN_IP:-this machine's address}:3000.
EOF
