# UMC1820 Studio Mixer `v1.3.0` (Rust + egui + CoreAudio / ALSA)

Cross-platform software mixing console (macOS & Linux) compatible with **Behringer UMC1820** and **any CoreAudio / ALSA / JACK audio interface**.

> **Created by Kapi** · Version **1.3.0**

---

## Mixer Architecture
- **Up to 16 Input Strips (8 Stereo pairs ↔ 16 Mono)** : Hardware input selector (`In 1..N`, stereo pairs, or `None / Synth`), direct output selector (`To Master`, `Out 1..N`, or `None`), left/right reordering (`◀` / `▶`), bank view (`1–8`, `9–16`, `All`), rotary Gain (`-12` to `+24 dB`), **Stereo Pan (`L..C..R`)**, **Phase Invert (`Ø`)**, up to 5 insert slots (AU / VST3 / VST2), **5-Band EQ** with centered **Mid (1 kHz)** knob (`80 Hz`, `400 Hz`, `1 kHz`, `2.5 kHz`, `10 kHz`), Aux sends, Solo & Mute, Fader, and Peak/RMS VU meter.
- **Stereo or Split Mono Aux Buses (4 Stereo ↔ 8 Mono)** : Switchable on the fly per pair or globally, with hardware output routing, **Stereo Pan**, **Pre-Fader / Post-Fader (`PRE` / `PST`)** toggle per bus (default: `Aux 1–4` Pre, `Aux 5–8` Post), and output alignment delay.
- **1 Master Strip** : Hardware output selector, 5 inserts, 5-band EQ, Mute, Fader, stereo VU meter, alignment delay, and safety limiter (**no Gain, no Solo, no Aux sends**).

## Live-Sound DSP & Workflow
- **Built-in Strip Dynamics (`DYN`)** — zero insert slots consumed:
  - **HPF**: `20–400 Hz`
  - **Noise Gate**: threshold `-72..0 dB`, release `10–500 ms`, open/closed indicator
  - **Compressor**: threshold `-48..0 dB`, ratio `1:1..12:1`, attack `1–100 ms`, release `20–600 ms`, makeup `0–18 dB`, live GR readout
- **Mute Groups (`MG1`–`MG4`)** : Per-strip assignment badges and instant group mute toggles (`MG MUTE` indicator).
- **DCA / VCA Groups (`DCA 1`–`DCA 4`)** : Collapsible bar with level sliders (`-60..+12 dB`) and mutes multiplying assigned strips without moving their faders.
- **Scene Snapshots** : Save, recall, update, and delete full mix snapshots (keyboard shortcuts `1`–`9` when unlocked and not typing; also recallable from the iPad remote).
- **Real-Time RTA Spectrum Analyzer** : 32-band log-spaced Goertzel analyzer on the Master bus (`20 Hz – 20 kHz`) with peak hold and dominant frequency readout.
- **Output Alignment Delay (`0–100 ms`)** : Per Aux and Master bus, with acoustic distance readout (`m`).
- **Master Safety Brickwall Limiter** : Toggleable limiter with adjustable ceiling (`-12.0` to `0.0 dB`, default `-0.5 dB`).
- **Live Stereo Master WAV Recording** : Lock-free ring buffer feeding a background thread writing 16-bit PCM WAV files (`REC WAV`).
- **Console Lock (`Lock` / `LOCKED`)** : Disables faders, mutes, solos, knobs, routing, MIDI, insert bypass, and scene recall to prevent accidental live clicks.

## Signal Flow
```text
Input -> Gain -> Ø Phase -> HPF/Gate/Comp -> Inserts (5) -> 5-Band EQ
      -> [Pre-Fader Aux tap] -> Fader x DCA -> [Post-Fader Aux tap] -> Pan -> Output / Master
Aux / Master -> Alignment Delay (0–100 ms) -> [Master Safety Limiter + RTA + WAV Rec] -> Hardware Out
```

## Plugins, MIDI, Player & Sets
- **Apple AudioUnit (macOS)** : `AudioComponentFindNext` (`aufx`, `aumf`, `aumu`), native Cocoa UI (`kAudioUnitProperty_CocoaUI` / `AUGenericView`), MIDI via `MusicDeviceMIDIEvent`.
- **VST3 (macOS & Linux)** : COM hosting (`IComponent`, `IAudioProcessor`, `IEditController`, `IPlugView`, `IPlugFrame`), MIDI (`IEventList` + `IMidiMapping`), native `NSView` / X11 GUI.
- **VST2 (macOS & Linux)** : C-ABI hosting (`AEffect`, `effProcessEvents`, `effEditOpen` / `effEditIdle`), native GUI window.
- **Real-Time MIDI Inputs (CoreMIDI / ALSA)** : Per-strip device selector (`All`, `None`, or specific port) and channel filter (`OFF`, `OMNI`, `CH 1–16`).
- **Built-in MP3 / WAV Player** : Play / Pause / Stop, seek, loop, gain, routing to Master or any input strip.
- **Save & Load Set (`.umcset`, v5)** : Complete JSON persistence (strips, dynamics, Mute Groups, DCA, scenes, Aux Pre/Post, limiter, I/O routing, plugins + params, player state). Fully backward-compatible with older v1–v4 set files via `#[serde(default)]`.

## iPad / Mobile Web Remote (WebSocket + OSC)
- **Built-in HTTP/WebSocket Server (`port 8080`, fallback `8080–8090`)** : Open the `iPad / OSC` menu to view/copy the local URL (e.g. `http://192.168.1.42:8080`) and open it in Safari on iPad/phone. Includes faders, VU meters, Gain, Pan, `Ø` Phase, EQ, Aux sends, inserts, player, **Lock**, **MG1–4**, **DCA 1–4**, and **Scene recall** (keeps structural mono/stereo, I/O, and MIDI selectors hidden for live safety).
- **UDP OSC Server (`port 9000`, fallback `9000–9010`)** :
  - `/strip/{1..25|master}/volume` (`0..1`), `/volume_db` (`-60..12`), `/gain` (`-12..24`)
  - `/strip/{1..25|master}/mute` (`>0.5`), `/solo` (`>0.5`)
  - `/strip/{1..25|master}/aux/{1..8}` (`0..1`)
  - `/strip/{1..25|master}/eq/{low|low_mid|mid|high_mid|high}` (`-15..15`)
  - `/player/play`, `/player/pause`, `/player/stop`

## Build & Verify

### macOS (`.app` bundle with App Icon)
Requirements: **Rust (`rustc >= 1.88`)** and **Xcode Command Line Tools** (`xcode-select --install`).

```bash
# Check, test, and lint
cargo check && cargo test && cargo clippy -- -D warnings

# Run directly in release mode
cargo run --release

# Build standalone macOS .app bundle
chmod +x build_macos_app.sh && ./build_macos_app.sh
# Add --universal for Apple Silicon + Intel
```

### Linux (AppImage or ALSA / PipeWire-JACK + VST3 / VST2)
One-command dependency install, release build, and AppImage packaging:

```bash
chmod +x build_linux_appimage.sh
./build_linux_appimage.sh --install-deps --install
```

*(Or build manually:)*

```bash
# Ubuntu / Debian / Mint / Pop!_OS
sudo apt update && sudo apt install -y build-essential pkg-config libasound2-dev libgtk-3-dev libxcb-render0-dev libxcb-shape0-dev libxcb-xfixes0-dev zenity

# Fedora / RHEL
sudo dnf install -y gcc pkgconf-pkg-config alsa-lib-devel gtk3-devel zenity

# Arch / Manjaro
sudo pacman -S --needed base-devel pkgconf alsa-lib gtk3 zenity

cargo run --release
```
