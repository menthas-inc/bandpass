# Bandpass for Android

The personal app of spec 018 (`docs/specs/018-android-app/`), drawn as Tide (`design/android/tide/`). The feasibility spike it grew from is in git history (`c3c6981`).

```bash
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
./gradlew testDebugUnitTest lintDebug        # what the pre-commit gate runs when android/ changes
./gradlew assembleRelease                    # signed with the local keystore (keystore.properties, gitignored)
adb install -r app/build/outputs/apk/release/app-release.apk
```

## Play internal testing

Testers install from Play's internal track (app "Bandpass" under your developer account; Play signs with its own key, `release.jks` is the upload key). Join link: <the internal track's join link>. Testers are the "Bandpass testers" email list. A phone with a sideloaded build (an APK installed by hand, signed with our key, not Play's) gets "Item not found" from Play for the app: uninstall it first, which deletes the app's data on that phone (back it up as below if it matters).

To release: raise `versionCode` in `app/build.gradle.kts` (Play refuses a code it has seen), then `./gradlew bundleRelease` and upload `app/build/outputs/bundle/release/app-release.aab` as a new release on Test and release, Internal testing. A tester's sync needs their own server token.

## A copy of the phone's data

The daily app (`dev.bandpass`) is a release build, so adb cannot read its data, and Android's own backup is off. To copy it to the Mac (the database and the settings; never the WebView folder, which holds the Bandcamp session):

```bash
./gradlew assembleRelease -PdebuggableRelease        # the same app and key, readable over adb
adb shell am force-stop dev.bandpass
adb install -r app/build/outputs/apk/release/app-release.apk     # over the existing app: its data stays
mkdir -p ~/bandpass-phone-backup && chmod 700 ~/bandpass-phone-backup
adb exec-out run-as dev.bandpass tar c --exclude=./app_webview --exclude=./cache --exclude=./code_cache --exclude=./no_backup . > ~/bandpass-phone-backup/dev.bandpass-$(date +%Y%m%d-%H%M%S).tar
./gradlew assembleRelease && adb install -r app/build/outputs/apk/release/app-release.apk   # the normal build straight back
```

The copy is personal data: every playlist with its names and titles, the heard record and the play log. Keep it where it is, out of the repo. The sync's token is in it only sealed, under a key that never leaves the phone.

Never uninstall the app to do any of this: uninstalling is what deletes the data. `./gradlew connectedDebugAndroidTest` installs and then removes the separate debug copy (`dev.bandpass.debug`); it does not touch the daily app.

Icons are generated from the design's SVGs: `/usr/bin/python3 -I tools/svg2vector.py`.
