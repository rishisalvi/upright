#!/bin/sh
# Opens Sproing from source. macOS only shows notifications from a signed app it can identify,
# so this runs a locally signed copy of Electron named Sproing.
set -e
cd "$(dirname "$0")/.."
app=dist/dev/Sproing.app
version=$(cat node_modules/electron/dist/version)

# Signing again would make macOS ask for the camera again, so only do it for a new Electron.
if [ ! -d "$app" ] || [ "$(cat dist/dev/version 2>/dev/null)" != "$version" ]; then
  rm -rf dist/dev
  mkdir -p dist/dev
  cp -Rc node_modules/electron/dist/Electron.app "$app"
  plist="$app/Contents/Info.plist"
  plutil -replace CFBundleIdentifier -string com.sproing.dev "$plist"
  plutil -replace CFBundleDisplayName -string Sproing "$plist"
  plutil -replace NSCameraUsageDescription -string "Sproing watches your posture. Video stays on this Mac and is never saved." "$plist"
  codesign --force --deep --sign - "$app"
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
  echo "$version" > dist/dev/version
fi
open -n "$app" --args "${1:-$PWD}" ${2:+"$2"} ${3:+"$3"}
