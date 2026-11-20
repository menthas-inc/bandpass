#!/bin/sh
# The research service on its own (the person's ask, 2026-10-19): launchd keeps the SOCKS tunnel, the crawl service and
# the background crawler (ring1) running across logouts, app restarts and crashes, with no session or terminal open.
# The crawl still needs the research Chrome profile open with the dev extension's fetcher on: only a browser fetches.
#   sh ml/service/install.sh      (re)install and start      sh ml/service/uninstall.sh   stop and remove
# Logs: ~/bandpass-research-data/logs/<name>.log
set -eu
ML="$(cd "$(dirname "$0")/.." && pwd)"
DATA="$(cd "$ML/data" && pwd -P)"
AGENTS="$HOME/Library/LaunchAgents"
NODE="$(command -v node)"; DOCKER_DIR="$(dirname "$(command -v docker)")"
mkdir -p "$DATA/logs" "$AGENTS"
PATH_ENV="$DOCKER_DIR:$(dirname "$NODE"):/usr/bin:/bin:/usr/sbin:/sbin"

# bootout returns before the old job is gone; bootstrapping too soon fails with "Input/output error".
unload() { launchctl bootout "gui/$(id -u)/$1" 2>/dev/null || true; i=0; while launchctl print "gui/$(id -u)/$1" >/dev/null 2>&1 && [ $i -lt 50 ]; do sleep 0.2; i=$((i+1)); done; }

agent() {  # name, throttle seconds, then the program and its arguments
  name="$1"; throttle="$2"; shift 2
  plist="$AGENTS/com.bandpass.$name.plist"
  args=""; for a in "$@"; do args="$args<string>$a</string>"; done
  cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.bandpass.$name</string>
  <key>ProgramArguments</key><array>$args</array>
  <key>WorkingDirectory</key><string>$ML</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATH_ENV</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>$throttle</integer>
  <key>StandardOutPath</key><string>$DATA/logs/$name.log</string>
  <key>StandardErrorPath</key><string>$DATA/logs/$name.log</string>
</dict></plist>
EOF
  unload "com.bandpass.$name"
  launchctl bootstrap "gui/$(id -u)" "$plist"
  echo "started com.bandpass.$name"
}

agent tunnel 10 /usr/bin/ssh -N -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -D 127.0.0.1:1080 you@your-proxy-host
agent crawl 5 "$NODE" "$ML/crawler/server.mjs"
# ring1 runs in the research image: it waits (and launchd retries a minute later) while Docker is not up.
agent ring1 60 "$ML/bin/py" --name bandpass-ring1 policies/ring1/run.py

# The nightly snapshot of crawl.db (nightly.sh; the build moved to the server, 2026-11-19): 04:00 every day, not kept alive.
plist="$AGENTS/com.bandpass.nightly.plist"
cat > "$plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.bandpass.nightly</string>
  <key>ProgramArguments</key><array><string>/bin/sh</string><string>$ML/service/nightly.sh</string></array>
  <key>WorkingDirectory</key><string>$ML</string>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATH_ENV</string></dict>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$DATA/logs/nightly.log</string>
  <key>StandardErrorPath</key><string>$DATA/logs/nightly.log</string>
</dict></plist>
EOF
unload com.bandpass.nightly
launchctl bootstrap "gui/$(id -u)" "$plist"
echo "scheduled com.bandpass.nightly (04:00)"
