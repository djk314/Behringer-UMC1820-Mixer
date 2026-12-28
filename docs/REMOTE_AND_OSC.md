# iPad / Mobile Remote, OSC & Keyboard Shortcuts

The native Rust console automatically starts two local-network control servers:

| Protocol | Default Port | Purpose |
| --- | --- | --- |
| **HTTP + WebSocket** | `8080` *(fallback `8080–8090`)* | Touch-friendly Safari remote for iPad / mobile |
| **OSC (UDP)** | `9000` *(fallback `9000–9010`)* | TouchOSC, Lemur, hardware/software controllers |

---

## 1. Connecting an iPad or Smartphone

1. Connect your computer and iPad/phone to the **same Wi-Fi network**.
2. In the native Rust console, open the **`iPad / OSC ●`** menu.
3. Click the displayed URL (e.g., `http://192.168.1.42:8080`) to copy it.
4. Open that URL in **Safari** (or any mobile browser) and optionally add it to your Home Screen.

> **Minimalist live layout on iPad**: to reduce accidental changes during a show, the remote exposes faders, VU meters, Mute/Solo, Gain, Pan, Phase Invert (`Ø`), 5-band EQ, Aux sends, insert bypass/parameters, audio player, **Lock**, **Mute Groups (`MG1–4`)**, collapsible **DCA** bar, and **Scene** recall. Structural controls (mono/stereo splitting, hardware I/O routing, and MIDI port selectors) stay on the main console.

If your device cannot connect, make sure your macOS/Linux firewall allows incoming traffic on TCP port `8080` and UDP port `9000`.

---

## 2. OSC Reference (UDP Port `9000`)

Strip numbers are **1-indexed**:
- `1..16`: Input strips (`IN`)
- `17..24`: Aux buses (`AUX`)
- `25` or `master`: Master bus

### Strips

| OSC Address | Value (`float`) | Action |
| --- | --- | --- |
| `/strip/{n}/volume` | `0.0` to `1.0` | Linearized fader from `-60 dB` to `+12 dB` |
| `/strip/{n}/volume_db` | `-60.0` to `+12.0` | Direct fader level in dB |
| `/strip/{n}/gain` | `-12.0` to `+24.0` | Input gain in dB (Inputs) |
| `/strip/{n}/mute` | `> 0.5` = ON | Toggle strip Mute |
| `/strip/{n}/solo` | `> 0.5` = ON | Toggle strip Solo (non-Master) |
| `/strip/{n}/aux/{1..8}` | `0.0` to `1.0` | Send level to Aux bus `1..8` |
| `/strip/{n}/eq/{band}` | `-15.0` to `+15.0` | EQ gain in dB (`band` = `low`, `low_mid`, `mid`, `high_mid`, `high`) |

Examples:
- `/strip/1/volume 0.833` → sets `IN 1` to `0 dB`
- `/strip/master/volume_db -3.0` → sets Master to `-3.0 dB`
- `/strip/2/eq/mid 2.5` → boosts `IN 2` at 1 kHz by `+2.5 dB`
- `/strip/4/aux/1 0.6` → sends `IN 4` to Aux 1 at `60%`

### MP3 / WAV Player

| OSC Address | Action |
| --- | --- |
| `/player/play` | Start playback |
| `/player/pause` | Pause playback |
| `/player/stop` | Stop and rewind |

---

## 3. Keyboard Shortcuts (Main Console)

| Key | Action |
| --- | --- |
| `1` – `9` | Instantly recall Scene `1` – `9` *(disabled when console is locked or a text input is focused)* |
