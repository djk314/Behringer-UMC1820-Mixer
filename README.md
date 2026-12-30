# UMC1820 Studio Mixer `v1.3.0`

Cross-platform software mixing console (**Rust + egui + CoreAudio / ALSA**) built for the **Behringer UMC1820** and any CoreAudio / ALSA / JACK audio interface, paired with an **interactive Web console** (React / TypeScript / Web Audio) and a **touch iPad / mobile remote** (WebSocket + OSC).

> **Created by Kapi** · Current version: **1.3.0** ([Changelog](CHANGELOG.md))

<img width="1905" height="908" alt="UMC1820 Studio Mixer" src="https://github.com/user-attachments/assets/dda757f0-bb63-4e79-baad-fde372be80c9" />

## Documentation

As the console grows with live-sound and studio tools, documentation is split into concise guides:

- **[User Guide (`docs/USER_GUIDE.md`)](docs/USER_GUIDE.md)** — Strip architecture, signal flow, 5-band EQ, built-in dynamics (HPF / Gate / Compressor), Pre/Post Aux, Mute Groups, DCA, Scenes, RTA, Alignment Delay, Master Safety Limiter, WAV Recording, Console Lock, AU/VST3/VST2 plugins, MIDI, and `.umcset` sets.
- **[iPad Remote, OSC & Shortcuts (`docs/REMOTE_AND_OSC.md`)](docs/REMOTE_AND_OSC.md)** — Wi-Fi iPad/mobile setup (`port 8080`), UDP OSC address reference (`port 9000`), and keyboard shortcuts.
- **[Changelog (`CHANGELOG.md`)](CHANGELOG.md)** — Version history starting at `1.3.0`.
- **[Native Rust Crate README (`rust-umc1820-mixer/README.md`)](rust-umc1820-mixer/README.md)** — Standalone build notes and architecture summary for the native console.

## Key Features

### Console & Routing
- **Up to 16 Input Strips**: 8 stereo pairs switchable on the fly into 16 independent mono strips, with hardware input selector (`In 1..N`, stereo pairs, or `None / Synth`), direct output routing (`To Master`, `Out 1..N`, or `None`), left/right strip reordering (`◀` / `▶`), and bank switching (`1–8`, `9–16`, `All`).
- **Aux Buses (4 Stereo ↔ 8 Mono)**: Switchable per pair or globally, with hardware output routing and a per-bus **Pre-Fader / Post-Fader (`PRE` / `PST`)** toggle (stage monitors vs. effects).
- **Master Strip**: Main summing bus, hardware output selector, 5 inserts, 5-band EQ, Mute, Fader, stereo VU meter, alignment delay, and safety limiter (**no Gain, no Solo, no Aux sends**).
- **Routing Matrix** (Web console): Full tabular view of Aux sends, Pre/Post mode, and per-bus output delay.

### Audio Processing & Live Tools
- **Stereo Pan** (`L100` to `R100`) on Input and Aux strips (equal-power law in Rust / `StereoPannerNode` in Web Audio).
- **Phase Invert (`Ø`)** on every input strip.
- **Built-in Strip Dynamics (`DYN`)** without using any of the 5 insert slots:
  - **HPF (High-Pass Filter)**: `20–400 Hz`
  - **Noise Gate**: threshold `-72..0 dB`, release `10–500 ms` with open/closed indicator
  - **Compressor**: threshold `-48..0 dB`, ratio `1:1..12:1`, attack `1–100 ms`, release `20–600 ms`, makeup `0–18 dB` with live gain-reduction (GR) readout
- **5-Band EQ**: `80 Hz` (Low Shelf), `400 Hz`, **`1 kHz` (center Mid knob)**, `2.5 kHz`, and `10 kHz` (High Shelf).
- **4 Mute Groups (`MG1`–`MG4`)**: Instant muting of assigned strips (`M1..M4` badges and `MG MUTE` indicator).
- **4 DCA / VCA Groups (`DCA 1`–`DCA 4`)**: Collapsible bar with level sliders (`-60..+12 dB`) and mutes per group.
- **Scene Snapshots**: Save, recall, update, and delete full mix snapshots (keyboard shortcuts `1`–`9` and remote recall from iPad).
- **Real-Time RTA Spectrum Analyzer**: 64-band log-frequency Canvas 2D analyzer (Web) and 32-band Goertzel analyzer (Rust/egui) with peak hold and dominant frequency readout.
- **Output Alignment Delay** (`0–100 ms`, with acoustic distance in meters) on Aux and Master buses.
- **Master Safety Brickwall Limiter**: Toggleable limiter with adjustable ceiling (`-12.0..0.0 dB`, default `-0.5 dB`).
- **Live Stereo Master WAV Recording**: Direct 16-bit PCM capture (browser download on Web, lock-free background writer thread in Rust).
- **Console Lock (`Lock` / `LOCKED`)**: Prevents accidental clicks on faders, mutes, solos, knobs, routing, and scenes during live shows.

### Plugins, MIDI, Player & Presets
- **Up to 5 Insert Slots per Strip**: Apple AudioUnit (`aufx`, `aumf`, `aumu` on macOS), VST3, and VST2 (macOS & Linux) with native GUI windows (`NSView` / Cocoa / X11).
- **Real-Time MIDI Inputs (CoreMIDI / ALSA)**: Per-strip MIDI device selector and channel filter (`OFF`, `OMNI`, `CH 1–16`).
- **Built-in MP3 / WAV Player**: Play / Pause / Stop, seek bar, loop toggle, gain, and routing to Master or any input strip.
- **`.umcset` Set Files (v5)**: Full JSON save/load with backward compatibility for legacy v1–v4 sets.

## Quick Start

### Native Rust Console — macOS (CoreAudio + AU / VST3 / VST2)
Requirements: **Rust (`rustc >= 1.88`)** and **Xcode Command Line Tools** (`xcode-select --install`).

```bash
cd rust-umc1820-mixer

# Verify compilation, unit tests, and lints
cargo check && cargo test && cargo clippy -- -D warnings

# Run directly in release mode
cargo run --release

# Or build a standalone macOS .app bundle with AppIcon.icns
chmod +x build_macos_app.sh && ./build_macos_app.sh
# (pass --universal for Apple Silicon + Intel)
```

### Native Rust Console — Linux (AppImage or ALSA / PipeWire-JACK)
One-command install, release compile, and AppImage packaging (supports Ubuntu/Debian, Fedora, Arch, and openSUSE):

```bash
cd rust-umc1820-mixer
chmod +x build_linux_appimage.sh
./build_linux_appimage.sh --install-deps --install
```

*(Outputs `dist/UMC1820-Studio-Mixer-1.3.0-<arch>.AppImage` and optionally installs it to `~/.local/bin` with a desktop menu entry.)*

Or build and run manually:

```bash
# Ubuntu / Debian / Mint / Pop!_OS
sudo apt update && sudo apt install -y build-essential pkg-config libasound2-dev libgtk-3-dev libxcb-render0-dev libxcb-shape0-dev libxcb-xfixes0-dev zenity

# Fedora / RHEL
sudo dnf install -y gcc pkgconf-pkg-config alsa-lib-devel gtk3-devel zenity

# Arch / Manjaro
sudo pacman -S --needed base-devel pkgconf alsa-lib gtk3 zenity

cd rust-umc1820-mixer
cargo run --release
```

### Interactive Web Console (React / Web Audio Preview)
```bash
npm install
npm run dev
```

## Repository Structure

```text
.
├── docs/
│   ├── USER_GUIDE.md          # Complete user guide
│   └── REMOTE_AND_OSC.md      # iPad remote, OSC reference & shortcuts
├── rust-umc1820-mixer/        # Native Rust console (eframe/egui + cpal)
│   ├── src/audio/             # Real-time engine, DSP, MIDI, player, plugin host
│   ├── src/remote/            # HTTP/WebSocket iPad server + UDP OSC
│   └── src/ui/                # egui console UI, native editors, file dialogs
└── src/                       # Interactive Web console & Rust code explorer
```
