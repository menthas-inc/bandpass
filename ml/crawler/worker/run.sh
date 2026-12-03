#!/bin/sh
# The crawl's worker on the Whatbox slot (spec 024). Lives in ~/bandpass-worker beside worker.mjs (the bundle from
# `pnpm build:worker`) and a one-line file `queue`: the server's https origin, or unix:/q/q.sock for the trial.
#   run.sh start   start it afresh (replaces both containers; Chrome's logged-out profile goes with its own)
#   run.sh watch   for cron, every five minutes: start what stopped, restart both if they grew past the cap
#   run.sh stop    stop and remove both
# Two containers, so that Chrome holds no key: Chrome alone in one (no queue, no secret), the worker with the key in the
# other, joined to Chrome's network so the two share a loopback nobody else on the slot has. Nothing is published.
# What the slot's podman allows was probed 2026-12-02 (docs/specs/024-crawl-off-the-mac/impl-spec.md, "On Whatbox"):
# - a container runs as root whatever --user says, and Chrome refuses its sandbox as root: so each command drops to the
#   image's own unprivileged user, where Chrome reports itself adequately sandboxed with no flag of ours;
# - cgroups are off, so --memory and --cpus are not enforced: `watch` is the memory cap, `nice` the courtesy.
set -eu
DIR="$HOME/bandpass-worker"
NAME=bandpass-worker
CHROME=bandpass-chrome
IMG="ghcr.io/puppeteer/puppeteer@sha256:fc174f68cd5fee434175ff826920d18acc2116b552f3e69da8f55dd0aefc400c"
CAP_KB="${CAP_KB:-1500000}"   # private memory of everything in both containers, in KiB
APP=/home/pptruser
DROP="nice -n 10 setpriv --reuid=10042 --regid=10042 --clear-groups"

start() {
  QUEUE="$(cat "$DIR/queue")"
  case "$QUEUE" in
    unix:*) set -- -v "$DIR/trial:/q" ;;
    # The key is a podman secret (`podman secret create bandpass-worker-key <file>`), never an argument or a variable.
    https://*) set -- --secret bandpass-worker-key,uid=10042,mode=0400 -e KEY_FILE=/run/secrets/bandpass-worker-key ;;
    *) echo "queue must be an https origin or unix:<socket>" >&2; exit 2 ;;
  esac
  podman rm -f "$NAME" "$CHROME" >/dev/null 2>&1 || true
  podman run -d --name "$CHROME" -v "$DIR/worker.mjs:$APP/worker.mjs:ro" -w "$APP" \
    -e HOME="$APP" -e PUPPETEER_CACHE_DIR="$APP/.cache/puppeteer" -e PROFILE_DIR="$APP/profile" -e ROLE=chrome \
    "$IMG" $DROP node worker.mjs
  podman run -d --name "$NAME" --network "container:$CHROME" "$@" -v "$DIR/worker.mjs:$APP/worker.mjs:ro" -w "$APP" \
    -e HOME="$APP" -e QUEUE="$QUEUE" -e CHROME=http://127.0.0.1:9222 \
    "$IMG" $DROP node worker.mjs
}

running() { podman inspect -f '{{.State.Running}}' "$1" 2>/dev/null || echo none; }
# RssAnon, not VmRSS: Chrome's dozen processes share their file pages, and VmRSS counts those once each (1.1 GiB idle
# against a real few hundred MiB). `podman top` and `stats` need a cgroup, which this slot's containers do not have.
kb() { podman exec "$1" sh -c 'cat /proc/[0-9]*/status 2>/dev/null' | awk '/^RssAnon:/ { s += $2 } END { print s + 0 }'; }

watch() {
  c="$(running "$CHROME")"; w="$(running "$NAME")"
  [ "$c" = none ] && [ "$w" = none ] && exit 0      # never started, or stopped on purpose with `stop`
  if [ "$c" = none ] || [ "$w" = none ]; then start >/dev/null; echo "$(date -u +%FT%TZ) started afresh (one of the two was missing)"; exit 0; fi
  # The worker lives in Chrome's network: when Chrome's container starts again, the worker's must too.
  if [ "$c" != true ]; then podman start "$CHROME" >/dev/null; podman restart "$NAME" >/dev/null; echo "$(date -u +%FT%TZ) started (chrome had stopped)"; exit 0; fi
  if [ "$w" != true ]; then podman start "$NAME" >/dev/null; echo "$(date -u +%FT%TZ) started (the worker had stopped)"; exit 0; fi
  total=$(( $(kb "$CHROME") + $(kb "$NAME") ))
  if [ "$total" -gt "$CAP_KB" ]; then podman restart "$CHROME" >/dev/null; podman restart "$NAME" >/dev/null; echo "$(date -u +%FT%TZ) restarted at ${total} KiB"; fi
}

case "${1:-}" in
  start) start ;;
  watch) watch ;;
  stop) podman rm -f "$NAME" "$CHROME" >/dev/null 2>&1 || true ;;
  *) echo "usage: run.sh start|watch|stop" >&2; exit 2 ;;
esac
