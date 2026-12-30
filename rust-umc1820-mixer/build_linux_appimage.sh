#!/usr/bin/env bash
set -euo pipefail

# Install dependencies, compile in release mode, and package a standalone Linux AppImage
# for UMC1820 Studio Mixer.
#
# Usage:
#   ./build_linux_appimage.sh                  # Check deps (prompt to install), build, package AppImage
#   ./build_linux_appimage.sh --install-deps   # Auto-install system dependencies + Rust if missing
#   ./build_linux_appimage.sh --install        # Also install AppImage + desktop entry into ~/.local
#   ./build_linux_appimage.sh --yes            # Non-interactive (skip confirmation prompts)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "Error: This script must be run on Linux to build an AppImage." >&2
  exit 1
fi

AUTO_INSTALL_DEPS=false
INSTALL_DESKTOP=false
ASSUME_YES=false

for arg in "$@"; do
  case "$arg" in
    --install-deps) AUTO_INSTALL_DEPS=true ;;
    --install) INSTALL_DESKTOP=true ;;
    -y|--yes) ASSUME_YES=true ;;
    -h|--help)
      sed -n '4,11p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (use --help for usage)" >&2
      exit 1
      ;;
  esac
done

APP_NAME="UMC1820 Studio Mixer"
BIN_NAME="umc1820-studio-mixer"
ICON_SRC_256="$SCRIPT_DIR/assets/AppIcon.iconset/icon_256x256.png"
ICON_SRC_512="$SCRIPT_DIR/assets/AppIcon.iconset/icon_512x512.png"
DIST_DIR="$SCRIPT_DIR/dist"
APPDIR="$DIST_DIR/AppDir"
TOOLS_DIR="$DIST_DIR/tools"

VERSION="$(grep -m1 '^version' "$SCRIPT_DIR/Cargo.toml" | sed -E 's/.*"([^"]+)".*/\1/')"
if [[ -z "$VERSION" ]]; then
  VERSION="1.3.0"
fi

UNAME_ARCH="$(uname -m)"
case "$UNAME_ARCH" in
  x86_64|amd64)
    APPIMAGE_ARCH="x86_64"
    ;;
  aarch64|arm64)
    APPIMAGE_ARCH="aarch64"
    ;;
  *)
    echo "Error: Unsupported architecture '$UNAME_ARCH' for AppImage packaging." >&2
    exit 1
    ;;
esac

install_system_deps() {
  local sudo_cmd=""
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    if command -v sudo >/dev/null 2>&1; then
      sudo_cmd="sudo"
    else
      echo "Error: Need root privileges or sudo to install system packages." >&2
      exit 1
    fi
  fi

  if command -v apt-get >/dev/null 2>&1; then
    echo "==> Installing system dependencies via apt..."
    $sudo_cmd apt-get update
    $sudo_cmd apt-get install -y \
      build-essential pkg-config curl file desktop-file-utils \
      libasound2-dev libgtk-3-dev libxcb-render0-dev libxcb-shape0-dev libxcb-xfixes0-dev \
      zenity
  elif command -v dnf >/dev/null 2>&1; then
    echo "==> Installing system dependencies via dnf..."
    $sudo_cmd dnf install -y \
      gcc gcc-c++ make pkgconf-pkg-config curl file desktop-file-utils \
      alsa-lib-devel gtk3-devel libxcb-devel \
      zenity
  elif command -v pacman >/dev/null 2>&1; then
    echo "==> Installing system dependencies via pacman..."
    $sudo_cmd pacman -S --needed --noconfirm \
      base-devel pkgconf curl file desktop-file-utils \
      alsa-lib gtk3 libxcb \
      zenity
  elif command -v zypper >/dev/null 2>&1; then
    echo "==> Installing system dependencies via zypper..."
    $sudo_cmd zypper install -y \
      gcc gcc-c++ make pkg-config curl file desktop-file-utils \
      alsa-devel gtk3-devel libxcb-devel \
      zenity
  else
    echo "Error: Unsupported package manager. Install ALSA, GTK3, libxcb, pkg-config, curl, and zenity manually." >&2
    exit 1
  fi
}

check_deps() {
  local missing_deps=false
  for cmd in pkg-config curl; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
      missing_deps=true
    fi
  done
  if command -v pkg-config >/dev/null 2>&1; then
    if ! pkg-config --exists alsa gtk+-3.0 xcb-render xcb-shape xcb-xfixes 2>/dev/null; then
      missing_deps=true
    fi
  else
    missing_deps=true
  fi

  if [[ "$missing_deps" == "true" ]]; then
    if [[ "$AUTO_INSTALL_DEPS" == "true" ]]; then
      install_system_deps
    elif [[ "$ASSUME_YES" == "true" ]]; then
      install_system_deps
    elif [[ -t 0 ]]; then
      read -r -p "Missing build dependencies detected (ALSA/GTK3/libxcb/pkg-config). Install now? [Y/n] " reply
      reply="${reply:-Y}"
      if [[ "$reply" =~ ^[Yy]$ ]]; then
        install_system_deps
      else
        echo "Warning: Continuing without installing dependencies; build may fail." >&2
      fi
    else
      echo "Error: Missing system build dependencies. Re-run with --install-deps." >&2
      exit 1
    fi
  fi
}

ensure_rust() {
  if ! command -v cargo >/dev/null 2>&1; then
    if [[ -f "$HOME/.cargo/env" ]]; then
      # shellcheck source=/dev/null
      source "$HOME/.cargo/env"
    fi
  fi

  if ! command -v cargo >/dev/null 2>&1; then
    local do_install=false
    if [[ "$AUTO_INSTALL_DEPS" == "true" || "$ASSUME_YES" == "true" ]]; then
      do_install=true
    elif [[ -t 0 ]]; then
      read -r -p "Rust (cargo) is not installed. Install via rustup now? [Y/n] " reply
      reply="${reply:-Y}"
      if [[ "$reply" =~ ^[Yy]$ ]]; then
        do_install=true
      fi
    fi

    if [[ "$do_install" == "true" ]]; then
      echo "==> Installing Rust toolchain via rustup..."
      curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
      # shellcheck source=/dev/null
      source "$HOME/.cargo/env"
    else
      echo "Error: 'cargo' not found. Install Rust from https://rustup.rs/ and re-run." >&2
      exit 1
    fi
  fi
}

fetch_appimagetool() {
  if command -v appimagetool >/dev/null 2>&1; then
    echo "appimagetool"
    return 0
  fi

  local tool_bin="$TOOLS_DIR/appimagetool-${APPIMAGE_ARCH}.AppImage"
  if [[ ! -x "$tool_bin" ]]; then
    mkdir -p "$TOOLS_DIR"
    local url="https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-${APPIMAGE_ARCH}.AppImage"
    echo "==> Downloading appimagetool ($APPIMAGE_ARCH)..." >&2
    curl -fL "$url" -o "$tool_bin"
    chmod +x "$tool_bin"
  fi
  echo "$tool_bin"
}

check_deps
ensure_rust

echo "==> Building $BIN_NAME v$VERSION ($APPIMAGE_ARCH) in release mode..."
cargo build --release

BUILT_BIN="$SCRIPT_DIR/target/release/$BIN_NAME"
if [[ ! -f "$BUILT_BIN" ]]; then
  echo "Error: Compiled binary not found at $BUILT_BIN" >&2
  exit 1
fi

echo "==> Assembling AppDir at $APPDIR..."
rm -rf "$APPDIR"
mkdir -p \
  "$APPDIR/usr/bin" \
  "$APPDIR/usr/share/applications" \
  "$APPDIR/usr/share/icons/hicolor/256x256/apps" \
  "$APPDIR/usr/share/icons/hicolor/512x512/apps"

cp "$BUILT_BIN" "$APPDIR/usr/bin/$BIN_NAME"
chmod +x "$APPDIR/usr/bin/$BIN_NAME"

cat > "$APPDIR/AppRun" <<EOF
#!/usr/bin/env bash
set -euo pipefail
HERE="\$(dirname "\$(readlink -f "\$0")")"
exec "\$HERE/usr/bin/$BIN_NAME" "\$@"
EOF
chmod +x "$APPDIR/AppRun"

cat > "$APPDIR/$BIN_NAME.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=Cross-platform live & studio mixing console for Behringer UMC1820 (ALSA/JACK, VST3/VST2, iPad Remote)
Exec=$BIN_NAME
Icon=$BIN_NAME
Terminal=false
Categories=AudioVideo;Audio;Mixer;Music;
X-AppImage-Version=$VERSION
EOF
cp "$APPDIR/$BIN_NAME.desktop" "$APPDIR/usr/share/applications/$BIN_NAME.desktop"

if [[ -f "$ICON_SRC_256" ]]; then
  cp "$ICON_SRC_256" "$APPDIR/$BIN_NAME.png"
  cp "$ICON_SRC_256" "$APPDIR/usr/share/icons/hicolor/256x256/apps/$BIN_NAME.png"
  cp "$ICON_SRC_256" "$APPDIR/.DirIcon"
elif [[ -f "$ICON_SRC_512" ]]; then
  cp "$ICON_SRC_512" "$APPDIR/$BIN_NAME.png"
  cp "$ICON_SRC_512" "$APPDIR/usr/share/icons/hicolor/512x512/apps/$BIN_NAME.png"
  cp "$ICON_SRC_512" "$APPDIR/.DirIcon"
else
  echo "Warning: Icon PNG not found under assets/AppIcon.iconset; building without custom icon." >&2
fi

if [[ -f "$ICON_SRC_512" ]]; then
  cp "$ICON_SRC_512" "$APPDIR/usr/share/icons/hicolor/512x512/apps/$BIN_NAME.png"
fi

APPIMAGETOOL="$(fetch_appimagetool)"
OUTPUT_APPIMAGE="$DIST_DIR/UMC1820-Studio-Mixer-${VERSION}-${APPIMAGE_ARCH}.AppImage"
rm -f "$OUTPUT_APPIMAGE"

echo "==> Packaging AppImage: $OUTPUT_APPIMAGE"
if [[ "$APPIMAGETOOL" == "appimagetool" ]]; then
  ARCH="$APPIMAGE_ARCH" "$APPIMAGETOOL" "$APPDIR" "$OUTPUT_APPIMAGE"
else
  # --appimage-extract-and-run works even when libfuse2 / FUSE is unavailable.
  ARCH="$APPIMAGE_ARCH" "$APPIMAGETOOL" --appimage-extract-and-run "$APPDIR" "$OUTPUT_APPIMAGE"
fi
chmod +x "$OUTPUT_APPIMAGE"

if [[ "$INSTALL_DESKTOP" == "true" ]]; then
  LOCAL_BIN="$HOME/.local/bin"
  LOCAL_APPS="$HOME/.local/share/applications"
  LOCAL_ICONS="$HOME/.local/share/icons/hicolor/256x256/apps"
  mkdir -p "$LOCAL_BIN" "$LOCAL_APPS" "$LOCAL_ICONS"

  INSTALLED_PATH="$LOCAL_BIN/UMC1820-Studio-Mixer.AppImage"
  cp "$OUTPUT_APPIMAGE" "$INSTALLED_PATH"
  chmod +x "$INSTALLED_PATH"

  if [[ -f "$APPDIR/$BIN_NAME.png" ]]; then
    cp "$APPDIR/$BIN_NAME.png" "$LOCAL_ICONS/$BIN_NAME.png"
  fi

  cat > "$LOCAL_APPS/$BIN_NAME.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=$APP_NAME
Comment=Live & studio mixing console for Behringer UMC1820
Exec="$INSTALLED_PATH"
Icon=$BIN_NAME
Terminal=false
Categories=AudioVideo;Audio;Mixer;Music;
EOF
  if command -v update-desktop-database >/dev/null 2>&1; then
    update-desktop-database "$LOCAL_APPS" >/dev/null 2>&1 || true
  fi
  echo "==> Installed to: $INSTALLED_PATH"
  echo "==> Desktop entry added to: $LOCAL_APPS/$BIN_NAME.desktop"
fi

echo ""
echo "Done! Built Linux AppImage:"
echo "  $OUTPUT_APPIMAGE"
echo ""
echo "Run with:"
echo "  \"$OUTPUT_APPIMAGE\""
if [[ "$INSTALL_DESKTOP" == "false" ]]; then
  echo "Optional (install to ~/.local/bin + app menu):"
  echo "  ./build_linux_appimage.sh --install"
fi
