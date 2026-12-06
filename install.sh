#!/bin/bash
# Video Catter installer for Mac.
#
# The easy way (paste into Terminal):
#   curl -fsSL https://github.com/ankitbanait/video-catter/releases/latest/download/install.sh | bash
#
# What it does, in order:
#   1. finds the newest Video Catter release on GitHub and downloads its disk image (about 900 MB)
#   2. checks the download against the release's SHA-256 list (SHA256SUMS) and stops if it does not match
#   3. copies Video Catter into Applications (your own Applications folder if the main one is not writable)
#   4. clears the "downloaded from the internet" flag on the copied app, so macOS opens it without the warning
#      (Video Catter is not signed with a paid Apple developer certificate)
#   5. opens the app
# It installs nothing else, asks for no password and sends nothing anywhere.
#
# Other ways to run it:
#   bash install.sh                      same as above
#   bash install.sh "/path/Video Catter.dmg"   install from a disk image you already downloaded
set -euo pipefail

REPO="${VC_REPO:-ankitbanait/video-catter}"
APP_NAME="Video Catter"
DEST_DIR="${VC_DEST_DIR:-}"      # for testing: install somewhere else
NO_OPEN="${VC_NO_OPEN:-}"        # for testing: do not open the app afterwards

say() { printf '%s\n' "$*"; }
fail() { printf '\nCould not install: %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Darwin" ] || fail "this installer is for Mac. On Windows, download the Setup file from https://github.com/$REPO/releases/latest"
ARCH="$(uname -m)"
[ "$ARCH" = "arm64" ] || fail "this build needs a Mac with Apple silicon (M1 or newer). This Mac reports: $ARCH"

WORK="$(mktemp -d "${TMPDIR:-/tmp}/video-catter-install.XXXXXX")"
MOUNT=""
cleanup() {
  if [ -n "$MOUNT" ] && [ -d "$MOUNT" ]; then hdiutil detach "$MOUNT" -quiet 2>/dev/null || hdiutil detach "$MOUNT" -force -quiet 2>/dev/null || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

DMG="${1:-}"
if [ -n "$DMG" ]; then
  [ -f "$DMG" ] || fail "there is no file at $DMG"
  say "Installing from $DMG"
else
  say "Looking for the newest Video Catter release..."
  JSON="$(curl -fsSL -H 'Accept: application/vnd.github+json' "https://api.github.com/repos/$REPO/releases/latest")" \
    || fail "no release was found at https://github.com/$REPO/releases (or there is no internet connection)"
  URL="$(printf '%s' "$JSON" | grep -o '"browser_download_url": *"[^"]*arm64[^"]*\.dmg"' | head -n 1 | sed 's/.*"\(https[^"]*\)"$/\1/')"
  [ -n "$URL" ] || fail "the newest release has no Mac disk image. See https://github.com/$REPO/releases"
  SUMS_URL="$(printf '%s' "$JSON" | grep -o '"browser_download_url": *"[^"]*SHA256SUMS[^"]*"' | head -n 1 | sed 's/.*"\(https[^"]*\)"$/\1/')"
  DMG="$WORK/$(basename "$URL")"
  say "Downloading $(basename "$URL") ..."
  curl -fL --progress-bar -o "$DMG" "$URL" || fail "the download did not finish. Run the same command again to retry"
  # The download must match the release's SHA256SUMS. A release without one, or without a line for this file, is not installed.
  [ -n "$SUMS_URL" ] || fail "the newest release has no SHA256SUMS file, so the download cannot be checked. Nothing was installed"
  # GitHub turns spaces in uploaded file names into dots, so a line matches by its name either way.
  WANT="$(curl -fsSL "$SUMS_URL" | awk -v f="$(basename "$URL")" '{h=$1; n=substr($0, index($0, $2)); sub(/^\*/, "", n); d=n; gsub(/ /, ".", d); if (n == f || d == f) { print h; exit } }')"
  HAVE="$(shasum -a 256 "$DMG" | awk '{print $1}')"
  [ -n "$WANT" ] || fail "the release's SHA256SUMS has no line for $(basename "$URL"), so the download cannot be checked. Nothing was installed"
  [ "$WANT" = "$HAVE" ] || fail "the download does not match the release (expected $WANT, got $HAVE). Nothing was installed"
  say "Download checked: it matches the release."
fi

say "Opening the disk image..."
MOUNT="$WORK/mount"
mkdir -p "$MOUNT"
hdiutil attach "$DMG" -nobrowse -readonly -noautoopen -mountpoint "$MOUNT" -quiet || fail "the disk image could not be opened"
SRC="$(find "$MOUNT" -maxdepth 1 -name '*.app' -print | head -n 1)"
[ -n "$SRC" ] && [ -d "$SRC" ] || fail "the disk image has no app inside"
APP_FILE="$(basename "$SRC")"

if [ -z "$DEST_DIR" ]; then
  if [ -w /Applications ]; then DEST_DIR="/Applications"; else DEST_DIR="$HOME/Applications"; mkdir -p "$DEST_DIR"; fi
fi
DEST="$DEST_DIR/$APP_FILE"

# Close a running copy first, so its files can be replaced
if pgrep -f "$DEST/Contents/MacOS/" >/dev/null 2>&1; then
  say "Closing the running Video Catter..."
  osascript -e "tell application \"$DEST\" to quit" >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5 6 7 8 9 10; do pgrep -f "$DEST/Contents/MacOS/" >/dev/null 2>&1 || break; sleep 1; done
  pgrep -f "$DEST/Contents/MacOS/" >/dev/null 2>&1 && fail "Video Catter is still open. Quit it and run this again"
fi

say "Copying $APP_FILE to $DEST_DIR ..."
if [ -e "$DEST" ]; then rm -rf "$DEST.previous"; mv "$DEST" "$DEST.previous"; fi
if ditto "$SRC" "$DEST"; then rm -rf "$DEST.previous"; else
  rm -rf "$DEST"; [ -e "$DEST.previous" ] && mv "$DEST.previous" "$DEST"
  fail "the app could not be copied to $DEST_DIR"
fi

# macOS marks downloads and blocks unsigned apps that carry the mark. Clear it on this app only.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null || true
codesign --verify --deep --strict "$DEST" 2>/dev/null || say "Note: the app's built-in seal did not verify. If it does not open, download it again."

OLD="/Applications/Video Visor.app"
[ -d "$OLD" ] && [ "$DEST" != "$OLD" ] && say "Note: an older copy named Video Visor is still in Applications. It uses the same projects; you can move it to the Bin."

say ""
say "Video Catter is installed in $DEST_DIR."
if [ -z "$NO_OPEN" ]; then open "$DEST" || true; say "Opening it now. Next time, find it in Launchpad or Applications."; fi
