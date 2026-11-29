#!/usr/bin/env bash
set -euo pipefail

# Build a standalone macOS .app bundle for UMC1820 Studio Mixer with AppIcon.icns.
# Usage:
#   ./build_macos_app.sh              # Native architecture (Apple Silicon or Intel)
#   ./build_macos_app.sh --universal  # Universal binary (arm64 + x86_64)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Error: This script must be run on macOS to build a .app bundle with iconutil." >&2
  exit 1
fi

for cmd in cargo iconutil; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Error: '$cmd' not found. Please install Rust and Xcode Command Line Tools." >&2
    exit 1
  fi
done

APP_NAME="UMC1820 Studio Mixer"
BIN_NAME="umc1820-studio-mixer"
ICONSET_DIR="$SCRIPT_DIR/assets/AppIcon.iconset"
PLIST_PATH="$SCRIPT_DIR/macos/Info.plist"
DIST_DIR="$SCRIPT_DIR/dist"
APP_DIR="$DIST_DIR/$APP_NAME.app"
CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

UNIVERSAL=false
if [[ "${1:-}" == "--universal" ]]; then
  UNIVERSAL=true
fi

echo "==> Building $BIN_NAME in release mode..."
if [[ "$UNIVERSAL" == "true" ]]; then
  rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null 2>&1 || true
  cargo build --release --target aarch64-apple-darwin
  cargo build --release --target x86_64-apple-darwin
  BUILT_BIN="$SCRIPT_DIR/target/universal-release/$BIN_NAME"
  mkdir -p "$(dirname "$BUILT_BIN")"
  lipo -create \
    "$SCRIPT_DIR/target/aarch64-apple-darwin/release/$BIN_NAME" \
    "$SCRIPT_DIR/target/x86_64-apple-darwin/release/$BIN_NAME" \
    -output "$BUILT_BIN"
else
  cargo build --release
  BUILT_BIN="$SCRIPT_DIR/target/release/$BIN_NAME"
fi

if [[ ! -f "$BUILT_BIN" ]]; then
  echo "Error: Compiled binary not found at $BUILT_BIN" >&2
  exit 1
fi

echo "==> Assembling $APP_DIR..."
rm -rf "$APP_DIR"
mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"

cp "$BUILT_BIN" "$MACOS_DIR/$BIN_NAME"
chmod +x "$MACOS_DIR/$BIN_NAME"

if [[ ! -f "$PLIST_PATH" ]]; then
  echo "Error: Missing Info.plist at $PLIST_PATH" >&2
  exit 1
fi
cp "$PLIST_PATH" "$CONTENTS_DIR/Info.plist"

if [[ -d "$ICONSET_DIR" ]]; then
  echo "==> Generating AppIcon.icns from $ICONSET_DIR..."
  iconutil -c icns "$ICONSET_DIR" -o "$RESOURCES_DIR/AppIcon.icns"
else
  echo "Warning: $ICONSET_DIR not found; building without custom icon." >&2
fi

if command -v codesign >/dev/null 2>&1; then
  echo "==> Ad-hoc signing app bundle..."
  codesign --force --deep --sign - "$APP_DIR"
fi

echo ""
echo "Done! Built macOS application:"
echo "  $APP_DIR"
echo ""
echo "Launch with:"
echo "  open \"$APP_DIR\""
echo "Or copy to /Applications:"
echo "  cp -R \"$APP_DIR\" /Applications/"
