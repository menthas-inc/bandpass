# Android spike

The 2026-10-31 feasibility spike for a personal Android app (`docs/tech/decisions.md`, Android app). Not the app.

```bash
JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home" ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -S -n dev.bandpass.spike/.MainActivity --es mode default   # probe; --es action headless --ei delay 30 for the background job
adb logcat -s BPSPIKE
```

`--es action wishlist` hearts and un-hearts one album (refuses if it is already in the collection).
