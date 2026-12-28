# Changelog

All notable changes to **UMC1820 Studio Mixer** are documented in this file.

## [1.3.0] — 2026-12-27

### Added
- **Per-Aux Pre-Fader / Post-Fader (`PRE` / `PST`)** toggle (defaults: Aux 1–4 Pre, Aux 5–8 Post) across channel strips and the Routing Matrix.
- **Stereo Pan** (`L100` … `C` … `R100`) on Input and Aux strips.
- **Built-in Strip Dynamics (`DYN`)** without consuming insert slots: HPF (`20–400 Hz`), Noise Gate (`-72..0 dB`, `10–500 ms`), and Compressor (`-48..0 dB`, `1:1..12:1`, attack/release/makeup, live GR readout).
- **4 Mute Groups (`MG1`–`MG4`)** with strip badges (`M1..M4`) and `MG MUTE` indicator.
- **4 DCA / VCA Groups (`DCA 1`–`DCA 4`)** in a collapsible control bar with level sliders and mutes.
- **Scene Snapshots**: save, recall, update, and delete full mix snapshots with keyboard shortcuts `1`–`9` and iPad remote recall.
- **Phase Invert (`Ø`)** on every input strip.
- **Real-Time RTA Spectrum Analyzer**: 64-band log-frequency Canvas 2D analyzer (Web) and 32-band Goertzel analyzer (Rust/egui) with peak hold and dominant frequency readout.
- **Output Alignment Delay (`0–100 ms`)** on Aux and Master buses with acoustic distance readout (`m`).
- **Master Safety Brickwall Limiter** with adjustable ceiling (`-12.0..0.0 dB`, default `-0.5 dB`).
- **Live Stereo Master WAV Recording** (16-bit PCM browser download on Web; lock-free background writer thread in Rust).
- **Console Lock (`Lock` / `LOCKED`)** to prevent accidental live clicks.
- **Documentation**: updated English `README.md`, `docs/USER_GUIDE.md`, and `docs/REMOTE_AND_OSC.md`.
- **Versioning**: unified version number `1.3.0` (`v1.3`) across `Cargo.toml`, macOS `Info.plist`, `package.json`, Web UI, native Rust UI, and iPad remote.

### Changed
- `.umcset` set format bumped to **v5** while preserving backward compatibility with v1–v4 files.
