# UMC1820 Studio Mixer (Rust + egui + CoreAudio / ALSA)

Cross-platform software mixing console (macOS & Linux) compatible with **Behringer UMC1820** and **any CoreAudio / ALSA / JACK audio interface**.

## Mixer Architecture
- **Up to 16 Input Strips (8 Stereo pairs ↔ 16 Mono)** : Hardware input selector at the top of each strip (`In 1..N` mono, stereo pairs, or `None / Synth`), direct output selector (`To Master`, `Out 1..N`, or `None`), rotary Gain (-12 to +24 dB), up to 5 insert slots (Apple AU / VST3 / VST2), **5-Band EQ** with centered **Mid (1 kHz)** knob (80 Hz, 400 Hz, 1 kHz, 2.5 kHz, 10 kHz), Aux sends, Solo & Mute, Fader and Peak/RMS VU meter, plus left/right strip reordering.
- **Stereo or Split Mono Aux Buses** : 4 stereo pairs (`1/2`, `3/4`, `5/6`, `7/8`) switchable on the fly into **8 independent Mono buses** (per pair or globally), with hardware output selector (`Out 1..N`, `Out 1/2..`, `To Master`, or `None`).
- **1 Master Strip** : Hardware output selector at the top, 5 inserts, 5-band EQ, Mute, Fader, and stereo VU meter (**no Gain, no Solo, no Aux sends**).
- **Built-in MP3 / WAV Player** : Load `.mp3` / `.wav` files, Play / Pause / Stop, seek bar, loop toggle, level, and routing to Master or any input strip.
- **Save & Load Set (`.umcset`)** : Full JSON save/restore of strips, gains, EQ, I/O routing, Aux modes, player state, and plugins + parameters.

## Native Plugin GUIs & MIDI Synths
- **Apple AudioUnit (macOS)** : System scan via `AudioComponentFindNext` (`aufx`, `aumf` & `aumu` instruments), native Cocoa UI (`kAudioUnitProperty_CocoaUI` or `CoreAudioKit::AUGenericView`) and MIDI routing via `MusicDeviceMIDIEvent`.
- **VST3 (macOS & Linux)** : Full COM hosting (`IComponent`, `IAudioProcessor`, `IEditController`, `IPlugView`, `IPlugFrame`) with MIDI support (`IEventList` + `IMidiMapping`) and native `NSView` / X11 window.
- **VST2 (macOS & Linux)** : C-ABI hosting (`AEffect`, `effProcessEvents` MIDI, `effEditOpen` / `effEditIdle`) with native GUI window.
- **Real-Time MIDI Inputs (CoreMIDI / ALSA)** : Per-input-strip MIDI device selector (`All`, `None`, or specific port) and channel filter (`OFF`, `OMNI`, `Channel 1–16`).

## iPad / Mobile Web Remote (WebSocket + OSC)
- **Built-in Server (`port 8080`)** : On launch, open the `iPad / OSC` menu to view or copy the local URL (e.g. `http://192.168.1.42:8080`). Open it in **Safari on iPad or mobile** (on the same Wi-Fi) for real-time touch faders, VU meters, Mute/Solo, Gain, 5-band EQ, Aux sends, insert controls, and MP3/WAV player.
- **Lightweight UDP OSC Server (`port 9000`)** : Compatible with TouchOSC / Lemur (`/strip/{1..25}/volume` 0..1, `/volume_db`, `/gain`, `/mute`, `/solo`, `/aux/{1..8}`, `/eq/{low|low_mid|mid|high_mid|high}`, `/player/{play|pause|stop}`).

## Building a macOS `.app` Bundle (with App Icon)
1. Install or update Rust (**rustc >= 1.88 required**) :
   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
   rustup update stable
   ```
2. Ensure Xcode Command Line Tools are installed: `xcode-select --install`
3. Build the standalone macOS `.app` bundle (includes `AppIcon.icns` from `assets/AppIcon.iconset`):
   ```bash
   chmod +x build_macos_app.sh
   ./build_macos_app.sh
   ```
   *(Pass `--universal` to create a Universal Apple Silicon + Intel `.app`.)*
4. Launch `dist/UMC1820 Studio Mixer.app` or drag it to `/Applications`.

## Building on Linux (ALSA / PipeWire-JACK + VST3/VST2)
1. Install required system libraries:
   - **Ubuntu / Debian / Mint / Pop!_OS**:
     ```bash
     sudo apt update && sudo apt install -y build-essential pkg-config libasound2-dev libgtk-3-dev libxcb-render0-dev libxcb-shape0-dev libxcb-xfixes0-dev zenity
     ```
   - **Fedora / RHEL**:
     ```bash
     sudo dnf install -y gcc pkgconf-pkg-config alsa-lib-devel gtk3-devel zenity
     ```
   - **Arch / Manjaro**:
     ```bash
     sudo pacman -S --needed base-devel pkgconf alsa-lib gtk3 zenity
     ```
2. Build and run:
   ```bash
   cargo run --release
   ```
