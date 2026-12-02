#!/bin/sh
# The crawl's worker on the Whatbox slot (spec 024). Lives in ~/bandpass-worker beside worker.mjs (the bundle from
# `pnpm build:worker`) and a one-line file `queue`: the server's https origin, or unix:/q/q.sock for the trial.
#   run.sh start   start it afresh (replaces the container; its logged-out profile goes with it)
#   run.sh watch   for cron, every five minutes: start it if it stopped, restart it if it grew past the cap
#   run.sh stop    stop and remove it
# What the slot's podman allows was probed 2026-12-02 (docs/specs/024-crawl-off-the-mac/impl-spec.md, "On Whatbox"):
# - a container runs as root whatever --user says, and Chrome refuses its sandbox as root: so the command drops to the
#   image's own unprivileged user, where Chrome reports itself adequately sandboxed with no flag of ours;
# - cgroups are off, so --memory and --cpus are not enforced: `watch` is the memory cap, `nice` the courtesy.
set -eu
DIR="$HOME/bandpass-worker"
NAME=bandpass-worker
IMG="ghcr.io/puppeteer/puppeteer@sha256:fc174f68cd5fee434175ff826920d18acc2116b552f3e69da8f55dd0aefc400c"
CAP_KB="${CAP_KB:-1500000}"   # private memory of everything in the container, in KiB
APP=/home/pptruser

start() {
  QUEUE="$(cat "$DIR/queue")"
  case "$QUEUE" in
    unix:*) set -- -v "$DIR/trial:/q" ;;
    # The key is a podman secret (`podman secret create bandpass-worker-key <file>`), never an argument or a variable.
    https://*) set -- --secret bandpass-worker-key,uid=10042,mode=0400 -e KEY_FILE=/run/secrets/bandpass-worker-key ;;
    *) echo "queue must be an https origin or unix:<socket>" >&2; exit 2 ;;
  esac
  podman run -d --replace --name "$NAME" "$@" \
    -v "$DIR/worker.mjs:$APP/worker.mjs:ro" -w "$APP" \
    -e HOME="$APP" -e PUPPETEER_CACHE_DIR="$APP/.cache/puppeteer" -e PROFILE_DIR="$APP/profile" -e QUEUE="$QUEUE" \
    "$IMG" nice -n 10 setpriv --reuid=10042 --regid=10042 --clear-groups node worker.mjs
}

watch() {
  running="$(podman inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null || echo none)"
  [ "$running" = none ] && exit 0            # never started, or stopped on purpose with `stop`
  if [ "$running" != true ]; then podman start "$NAME" >/dev/null; echo "$(date -u +%FT%TZ) started"; exit 0; fi
  # `podman top` and `podman stats` need a cgroup, which this slot's containers do not have: the processes' own figures.
  # RssAnon, not VmRSS: Chrome's dozen processes share their file pages, and VmRSS counts those once each (1.1 GiB idle
  # against a real few hundred MiB). The proportional figure (smaps_rollup) is not readable here.
  kb="$(podman exec "$NAME" sh -c 'cat /proc/[0-9]*/status 2>/dev/null' | awk '/^RssAnon:/ { s += $2 } END { print s + 0 }')"
  if [ "$kb" -gt "$CAP_KB" ]; then podman restart "$NAME" >/dev/null; echo "$(date -u +%FT%TZ) restarted at ${kb} KiB"; fi
}

case "${1:-}" in
  start) start ;;
  watch) watch ;;
  stop) podman rm -f "$NAME" >/dev/null 2>&1 || true ;;
  *) echo "usage: run.sh start|watch|stop" >&2; exit 2 ;;
esac
