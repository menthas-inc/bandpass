# Commit checks, run by the shared gate (~/.claude/hooks/commit-gate.py), which decides when:
# only for a real commit, and no tests for a docs-only commit or code that already passed.
. "$GATE_LIB"

# The manifest is the permission boundary (BP-5). A staged manifest change is flagged so the
# spec's Permissions section is checked, and <all_urls> is refused outright.
if grep -qE '(^|/)manifest\.(json|ts)$|wxt\.config\.(ts|js)$' <<< "$GATE_FILES"; then
  echo "The manifest is in this commit. Make sure the spec's Permissions section justifies it (BP-5)."
  if git diff --cached | grep -qE '^\+.*<all_urls>'; then
    echo "BLOCKED: <all_urls> added to the manifest (BP-5)."
    exit 1
  fi
fi

tests_due || exit 0
run_scripts test lint typecheck

# The Android app (spec 018) has its own toolchain; run it only when the commit touches it.
if touches '^android/'; then
  step "the Android unit tests or lint failed (QUAL-1)." "(cd android && JAVA_HOME=\"\${ANDROID_JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}\" ./gradlew --console=plain -q testDebugUnitTest lintDebug)"
fi

# The iPhone app (spec 035): the package's tests run on the Mac with no simulator, then the app is built for one.
if touches '^ios/'; then
  step "the iPhone app's tests failed (QUAL-1)." "(cd ios/BandpassKit && swift test --quiet)"
  step "the iPhone app does not build (QUAL-1)." "(cd ios && xcodebuild -quiet -project Bandpass.xcodeproj -scheme Bandpass -destination 'generic/platform=iOS Simulator' -derivedDataPath .build/dd build)"
  step "the Mac app does not build (QUAL-1)." "(cd ios && xcodebuild -quiet -project Bandpass.xcodeproj -scheme BandpassMac -destination 'platform=macOS' -derivedDataPath .build/dd-native CODE_SIGNING_ALLOWED=NO build)"
fi
