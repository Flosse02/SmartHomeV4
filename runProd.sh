cd smarthome-dashboard
npm i
npm run build || exit 1
# Open the dashboard by the machine's LAN address, not localhost (CLAUDE.md "Network scope").
# Google sign-in for the calendar still happens at http://localhost:3000/signin (popup).
# Runs in the background and waits until the server answers before opening a browser.
LAN_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
URL="http://${LAN_IP:-localhost}:3000/"
(
  i=0
  until curl -s -o /dev/null "http://localhost:3000/" || [ $i -ge 180 ]; do sleep 1; i=$((i+1)); done
  if grep -qi microsoft /proc/version 2>/dev/null; then
    cmd.exe /c start "" "$URL" >/dev/null 2>&1   # WSL: use the Windows browser
  else
    xdg-open "$URL" >/dev/null 2>&1
  fi || echo "Open $URL in a browser"
) &
npm start