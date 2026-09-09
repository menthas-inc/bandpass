# Trying Bandpass before it is in the store

Paste this to a friend with the `bandpass-<version>-chrome.zip`.

> Bandpass is a Chrome extension for bandcamp.com. It is not in the Chrome Web Store yet, so it has to be loaded by hand. Two minutes:
>
> 1. Unzip the file somewhere you will not delete. Chrome reads it from that folder every time it starts, so not Downloads.
> 2. Open `chrome://extensions` in Chrome, turn on **Developer mode** (top right).
> 3. Press **Load unpacked** and pick the unzipped folder, the one with `manifest.json` in it.
> 4. Open bandcamp.com and log in. Go to your feed or your wishlist. A player bar sits at the bottom and a rail in the left margin.
>
> Chrome will show a "Disable developer mode extensions" message when it starts. Press the X, not Disable.
>
> It only ever talks to bandcamp.com, and it keeps nothing outside your own browser. Tell me what breaks: [where to send it].

## What to know

- No auto-update. A new build means a new zip, unzipped over the old folder, then the reload arrow on `chrome://extensions`.
- The unpacked copy has a different extension id from the store copy, so when the store version lands their local state (seen stories, queue, filters) does not carry over. They remove the unpacked one and install from the store link.
- Chrome, Edge, Brave and Arc all accept an unpacked extension the same way. Safari and Firefox do not.
- A packed `.crx` does not help: Chrome refuses to install one from outside the store.
