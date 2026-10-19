#!/bin/sh
# Stops and removes the research service's launchd agents (ml/service/install.sh). Leaves the data and the logs alone.
for name in tunnel crawl ring1 nightly; do
  launchctl bootout "gui/$(id -u)/com.bandpass.$name" 2>/dev/null && echo "stopped com.bandpass.$name"
  rm -f "$HOME/Library/LaunchAgents/com.bandpass.$name.plist"
done
