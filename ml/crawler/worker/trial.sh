#!/bin/sh
# The trial (spec 024 task 0.6), run on the Mac from the repository's root: the worker on Whatbox serves the Mac's own
# crawl queue through a tunnel that ends at a door passing two routes (trial-door.mjs).
#   trial.sh smoke   the tunnel, the socket and the door, checked from the worker's container against a stand-in
#                    service: no crawl job is handed out and nothing calls Bandcamp
#   trial.sh run     the trial itself: needs the crawl service up and the research Chrome closed; Ctrl-C ends it
# Before `run`: node ml/crawler/trial.mjs report "$(date +%s)000" (the Mac's figures), node ml/crawler/trial.mjs jobs --post.
# After:        node ml/crawler/trial.mjs report <the `since` this prints>
set -eu
HOST="${TRIAL_HOST:-you@your-proxy-host}"
IMG="ghcr.io/puppeteer/puppeteer@sha256:fc174f68cd5fee434175ff826920d18acc2116b552f3e69da8f55dd0aefc400c"
SSH="ssh -o BatchMode=yes -o ConnectTimeout=15"
RHOME="$($SSH "$HOST" 'echo $HOME')"
SOCK="$RHOME/bandpass-worker/trial/q.sock"
PIDS=""
cleanup() { for p in $PIDS; do kill "$p" 2>/dev/null || true; done; $SSH "$HOST" "rm -f '$SOCK'" 2>/dev/null || true; }

# The tunnel, once: sshd will not bind a socket path that exists, and makes it readable by the slot's user alone, while
# the worker runs as another uid inside its container (the folders above the socket keep every other customer out).
tunnel() {   # $1: the door's port
  $SSH "$HOST" "rm -f '$SOCK'"
  $SSH -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -R "$SOCK:127.0.0.1:$1" "$HOST" &
  TUNNEL=$!
  sleep 4
  $SSH "$HOST" "chmod 666 '$SOCK'"
}
# One ask over the socket, made as the worker's own user in the worker's own image.
ask() { $SSH "$HOST" "podman run --rm -v \$HOME/bandpass-worker/trial:/q $IMG setpriv --reuid=10042 --regid=10042 --clear-groups node -e 'require(\"http\").get({ socketPath: \"/q/q.sock\", path: \"$1\" }, (r) => { let b = \"\"; r.on(\"data\", (c) => (b += c)); r.on(\"end\", () => console.log(r.statusCode, b)); }).on(\"error\", (e) => console.log(\"no answer:\", e.code))'"; }

case "${1:-}" in
  smoke)
    trap cleanup EXIT
    node -e 'require("http").createServer((q, s) => { s.writeHead(200, { "Content-Type": "application/json" }); s.end(JSON.stringify({ waitMs: 5000, standIn: q.url })); }).listen(8797, "127.0.0.1")' & PIDS="$PIDS $!"
    SERVICE=http://127.0.0.1:8797 DOOR_PORT=8798 node ml/crawler/worker/trial-door.mjs & PIDS="$PIDS $!"
    sleep 1
    tunnel 8798; PIDS="$PIDS $TUNNEL"
    echo "--- the worker's route, through the door:"; ask "/api/next?start=1"
    echo "--- a route the door does not pass:";      ask "/api/answers?after=0"
    echo "--- the socket:"; $SSH "$HOST" "stat -c '%a %U' '$SOCK'"
    ;;
  run)
    STATE="$(curl -sf http://127.0.0.1:8787/api/state)" || { echo "the crawl service is not up on 127.0.0.1:8787" >&2; exit 1; }
    if [ "$(printf '%s' "$STATE" | node -e 'let s = ""; process.stdin.on("data", (c) => (s += c)).on("end", () => console.log(JSON.parse(s).fetcher.connected))')" != false ]; then
      echo "a fetcher is still asking the crawl service: close the research Chrome first (one rate, one address)" >&2; exit 1
    fi
    trap 'echo; echo "stopping the worker"; $SSH "$HOST" "\$HOME/bandpass-worker/run.sh stop" || true; cleanup; exit 0' INT TERM
    caffeinate -i -w $$ &
    node ml/crawler/worker/trial-door.mjs & PIDS="$PIDS $!"
    sleep 1
    echo "since $(date +%s)000"
    STARTED=0
    while :; do
      tunnel 8788
      if [ "$STARTED" = 0 ]; then $SSH "$HOST" "echo 'unix:/q/q.sock' > \$HOME/bandpass-worker/queue && \$HOME/bandpass-worker/run.sh start" >/dev/null; STARTED=1; echo "$(date +%T) the worker is started"; fi
      wait "$TUNNEL" || true
      echo "$(date +%T) the tunnel dropped; opening it again (the worker makes no call meanwhile)"
      sleep 5
    done
    ;;
  *) echo "usage: trial.sh smoke|run" >&2; exit 2 ;;
esac
