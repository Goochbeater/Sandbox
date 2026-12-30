#!/usr/bin/env bash
# Build the installable Android app. Needs a JDK 17+, Gradle 8.11+ and ANDROID_HOME with platform 35 + build-tools 35.
set -euo pipefail; cd "$(dirname "$0")/.."
node build.mjs
rm -rf android/app/src/main/assets/www; mkdir -p android/app/src/main/assets; cp -r dist android/app/src/main/assets/www; rm -f android/app/src/main/assets/www/sw.js
gradle -p android --no-daemon -q assembleRelease
cp android/app/build/outputs/apk/release/app-release.apk route.apk; ls -la route.apk
