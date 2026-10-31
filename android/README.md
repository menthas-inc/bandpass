# Bandpass for Android

The personal app of spec 018 (`docs/specs/018-android-app/`), drawn as Tide (`design/android/tide/`). The feasibility spike it grew from is in git history (`c3c6981`).

```bash
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
./gradlew testDebugUnitTest lintDebug        # what the pre-commit gate runs when android/ changes
./gradlew assembleRelease                    # signed with the local keystore (keystore.properties, gitignored)
adb install -r app/build/outputs/apk/release/app-release.apk
```

Icons are generated from the design's SVGs: `/usr/bin/python3 -I tools/svg2vector.py`.
