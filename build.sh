#!/bin/bash
# Builds VimMarkdown.app with the Swift toolchain (Xcode or Command Line Tools).
# Usage: ./build.sh            -> build/VimMarkdown.app
#        ./build.sh install    -> also copies it to /Applications
set -euo pipefail
cd "$(dirname "$0")"

APP="build/VimMarkdown.app"
ARGS=(-c release)
# UNIVERSAL=1 builds for Apple silicon and Intel (needs full Xcode).
if [ "${UNIVERSAL:-}" = "1" ]; then ARGS+=(--arch arm64 --arch x86_64); fi
swift build "${ARGS[@]}"
BIN="$(swift build "${ARGS[@]}" --show-bin-path)/VimMarkdown"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/VimMarkdown"
cp Resources/Info.plist "$APP/Contents/Info.plist"
cp -R Resources/web "$APP/Contents/Resources/web"
if [ -f Resources/AppIcon.png ]; then
  ICONSET="build/AppIcon.iconset"; rm -rf "$ICONSET"; mkdir -p "$ICONSET"
  for s in 16 32 128 256 512; do
    sips -z $s $s Resources/AppIcon.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
    sips -z $((s*2)) $((s*2)) Resources/AppIcon.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"
fi
codesign --force --deep --sign - "$APP"
echo "Built $APP"

if [ "${1:-}" = "install" ]; then
  rm -rf "/Applications/VimMarkdown.app"
  cp -R "$APP" /Applications/
  echo "Installed to /Applications/VimMarkdown.app"
fi
