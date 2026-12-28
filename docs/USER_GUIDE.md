# User Guide — UMC1820 Studio Mixer

This guide explains how to configure and operate the studio and live-sound features of **UMC1820 Studio Mixer** across both the **native Rust** console and the **Web** console.

---

## 1. Strip Overview

The console manages up to **25 strips**:

| Type | Count | Purpose |
| --- | --- | --- |
| **Inputs (`IN`)** | 8 stereo pairs ↔ 16 mono | Microphones, line instruments, MIDI synths, or MP3/WAV player return |
| **Aux (`AUX`)** | 4 stereo pairs ↔ 8 mono | Stage monitors (IEM / wedges), parallel FX, subgroups, or zone outputs |
| **Master** | 1 stereo bus | Main summing bus (no Gain, no Solo, no Aux sends) |

### Switching Stereo ↔ Mono
- **Per pair**: click `Stereo → Mono` / `Mono → Stereo` (Inputs) or `Split Mono` / `Link Stereo` (Aux).
- **Globally**: open the `Audio` menu → `Inputs: 8 Stereo → 16 Mono` or `Aux: 4 Stereo → 8 Mono`.
- Use the **input bank** selector (`IN: 1–8`, `IN: 9–16`, `IN: 1–16 (All)`) to keep the workspace readable in 16-mono mode.

### Reordering Input Strips
Use the `◀` and `▶` buttons at the top of any input strip to move it left or right without altering its hardware routing assignment.

---

## 2. Signal Flow (Per Strip)

Real-time processing order (allocation-free in the Rust audio callback):

1. **Hardware Input / Audio Source** (`In 1..N`, stereo pair, or `None / Synth` for a MIDI virtual instrument).
2. **Input Gain** (`-12 dB` to `+24 dB`, Input strips only).
3. **Phase Invert `Ø`** (180°, Input strips only — useful when combining two microphones on one source).
4. **Built-in Dynamics (`DYN`)**: **HPF** → **Noise Gate** → **Compressor**.
5. **Inserts (up to 5)**: AU / VST3 / VST2 plugins in series, with per-slot **Bypass**.
6. **5-Band EQ**: `LO` (80 Hz), `LM` (400 Hz), `MID` (1 kHz center knob), `HM` (2.5 kHz), `HI` (10 kHz).
7. **Pre-Fader Aux Tap**: feeds any Aux bus set to `PRE` (after Mute/Solo, before fader and DCA).
8. **Channel Fader** (`-60 dB / -∞` to `+12 dB`) × **DCA multiplier** (when assigned to a DCA group).
9. **Post-Fader Aux Tap**: feeds any Aux bus set to `PST`.
10. **Stereo Pan** (`L100` … `C` … `R100`, Input & Aux strips).
11. **Alignment Delay** (`0–100 ms`, Aux & Master strips only).
12. **Master Safety Limiter** (Master strip only).

---

## 3. Built-in Dynamics (`DYN`)

Click **`DYN`** (Input) or **`DYN / DLY`** (Aux / Master) to open the dynamics panel. It consumes **zero** insert slots.

- **HPF (High-Pass Filter)**: roll off low-end rumble and proximity boom on vocals and non-bass sources (20–400 Hz, e.g. 80–120 Hz).
- **Noise Gate**: attenuates bleed below threshold (`-72` to `0 dB`) with adjustable release (`10–500 ms`). A red indicator lights when the gate is closed.
- **Compressor**: threshold (`-48` to `0 dB`), ratio (`1:1` to `12:1`), attack (`1–100 ms`), release (`20–600 ms`), and makeup gain (`0–18 dB`), with live **GR** (gain reduction) readout in dB.
- **Group Assignments**: checkboxes for **Mute Groups (`MG1`–`MG4`)** and selector for **DCA Group (`None`, `DCA 1`–`DCA 4`)**.
- **Output Alignment Delay (Aux / Master)**: `0–100 ms`, displayed with its approximate acoustic distance (`1 ms ≈ 0.343 m`).
- **Global Aux Pre/Post Toggles (Inputs)**: quick buttons to switch each of the 8 Aux buses between `PRE` and `PST`.

---

## 4. Pre-Fader vs. Post-Fader Aux Sends

A **`PRE` / `PST`** toggle button appears under every Aux send knob (and in each Aux column header inside the **Routing Matrix** on the Web console):

- **`PRE` (Pre-Fader — blue)**: send level is independent of the strip's main fader. Default for **Aux 1–4** (ideal for stage monitors / IEMs).
- **`PST` (Post-Fader — amber)**: send level tracks the strip's fader and DCA level. Default for **Aux 5–8** (ideal for reverbs, delays, and parallel recording feeds).

---

## 5. Live Control Bar

Located directly below the main menu bar:

### Console Lock (`Lock` / `LOCKED`)
Prevents accidental clicks during a show. When locked, faders, mutes, solos, gains, pans, EQ, Aux sends, routing selectors, MIDI selectors, insert bypass toggles, and scene recalls are disabled. The RTA analyzer and WAV record toggle remain available.

### Mute Groups (`MG1`–`MG4`)
1. Open `DYN` on each strip you want to group and check `MG1`–`MG4`.
2. Badges (`M1..M4`) appear at the top of assigned strips.
3. Toggle `MG1`–`MG4` in the live bar to mute or unmute the entire group at once (affected strips show `MG MUTE`).

### DCA / VCA Groups (`DCA ▼`)
Expands a bar with 4 sliders (`-60..+12 dB`) and 4 Mute (`M`) buttons. A DCA scales the output level of every assigned strip (badge `D1..D4`) without moving their individual faders.

### Scene Snapshots
- **Save new**: enter a scene name and click **`+`**.
- **Recall**: click a numbered button **`1`–`9`** (or press keyboard keys **`1`–`9`** when unlocked and not typing in a text field).
- **Update**: click **`Upd`** to overwrite the active scene with the current mix.
- **Delete**: click **`Del`**.

> Each scene captures faders, gains, pans, phase invert, mutes, solos, EQ, dynamics, Aux sends, Pre/Post Aux mode, Mute Groups, DCA levels/mutes, alignment delays, and Master limiter settings.

### Master Safety Limiter (`LIM ON / OFF`)
Brickwall protection against sudden peaks on the main output.
- Enabled by default with a **Ceiling** of **`-0.5 dB`** (adjustable from `-12.0` to `0.0 dB`).

### Real-Time Spectrum Analyzer (`RTA`)
Opens a resizable `20 Hz – 20 kHz` logarithmic spectrum window on the Master bus featuring:
- Green → amber → red level coloring
- Slow-decay white **peak hold** bars
- Dominant peak frequency and level readout

### Live Stereo Master WAV Recording (`● REC WAV`)
- Records the stereo Master bus directly to **16-bit PCM `.wav`**.
- **Native Rust console**: prompts for a destination file; writes on a dedicated background thread (zero impact on the real-time audio callback) and finalizes the WAV header cleanly when stopped.
- **Web console**: downloads the recorded `.wav` file automatically when you stop recording.

---

## 6. Plugins (AU / VST3 / VST2) & MIDI

- Every strip provides **5 insert slots**.
- Click `+ Slot N` to search and load installed plugins (filter by `All`, `AU`, `VST3`, `VST2`).
- Click an occupied slot to open its native GUI editor or adjust exposed parameters.
- **MIDI (Input strips only)**: enable and rescan ports from the `MIDI` menu, then pick the device (`All`, `None`, or a specific port) and channel (`OFF`, `OMNI`, `CH 1–16`) at the top of each strip.

---

## 7. MP3 / WAV Player & `.umcset` Files

- **Audio Player**: `View` → `Show MP3/WAV Player`. Route playback directly to **Master** or into any **input strip** to process it through EQ, dynamics, inserts, and Aux sends.
- **Saving & Loading Sets (`.umcset`, v5)**: `File` → `Save Set` / `Load Set`. Persists strips, routing, plugins + parameters, dynamics, Mute Groups, DCA, scenes, Aux Pre/Post, Master limiter, and player state.
- **Backward Compatibility**: older v1, v2, v3, and v4 `.umcset` files load cleanly with safe defaults for newly added live features.
