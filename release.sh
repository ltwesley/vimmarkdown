#!/bin/bash
# Builds a Developer ID-signed, notarized DMG you can share with anyone.
#
# One-time setup:
#   1. A "Developer ID Application" certificate in your login keychain
#      (Xcode > Settings > Accounts > Manage Certificates > + > Developer ID Application).
#   2. Notarization credentials saved in the keychain:
#        xcrun notarytool store-credentials VimMarkdown-notary \
#          --apple-id you@example.com --team-id ABCDE12345
#      It prompts for an app-specific password (create one at account.apple.com).
#
# Usage: ./release.sh   ->  build/VimMarkdown-<version>.dmg
# Override with SIGN_IDENTITY="Developer ID Application: ..." or NOTARY_PROFILE=name.
set -euo pipefail
cd "$(dirname "$0")"

PROFILE="${NOTARY_PROFILE:-VimMarkdown-notary}"
IDENTITY="${SIGN_IDENTITY:-$(security find-identity -v -p codesigning | grep -m1 'Developer ID Application' | sed -E 's/.*"(.*)".*/\1/' || true)}"
if [ -z "$IDENTITY" ]; then
  echo "No 'Developer ID Application' certificate found in your keychain. See the setup notes at the top of this script." >&2
  exit 1
fi
VERSION="$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' Resources/Info.plist)"
APP="build/VimMarkdown.app"
DMG="build/VimMarkdown-$VERSION.dmg"

echo "==> Building (universal if possible)"
UNIVERSAL=1 bash build.sh || { echo "Universal build failed; building for this Mac's architecture only"; bash build.sh; }
lipo -info "$APP/Contents/MacOS/VimMarkdown"

echo "==> Signing with: $IDENTITY"
codesign --force --options runtime --timestamp --sign "$IDENTITY" "$APP"
codesign --verify --strict --verbose=2 "$APP"

echo "==> Making $DMG"
STAGE="build/dmg"
rm -rf "$STAGE" "$DMG"
mkdir -p "$STAGE"
cp -R "$APP" "$STAGE/"
[ -f RELEASE_NOTES.md ] && cp RELEASE_NOTES.md "$STAGE/"
ln -s /Applications "$STAGE/Applications"
hdiutil create -volname "VimMarkdown" -srcfolder "$STAGE" -ov -format UDZO "$DMG"
codesign --force --timestamp --sign "$IDENTITY" "$DMG"

echo "==> Notarizing (usually a few minutes)"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$DMG"

echo "==> Checking Gatekeeper"
spctl --assess --type open --context context:primary-signature --verbose=2 "$DMG"
echo "Done: $DMG"
