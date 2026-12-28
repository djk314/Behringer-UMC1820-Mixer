# UMC1820 Studio Mixer

Console de mixage logicielle multi-plateforme (**Rust + egui + CoreAudio / ALSA**) conçue pour la **Behringer UMC1820** et toute interface audio CoreAudio / ALSA / JACK, accompagnée d'une **console Web interactive** (React / TypeScript / Web Audio) et d'une **télécommande tactile iPad / mobile** (WebSocket + OSC).

> **Created by Kapi**

<img width="1905" height="908" alt="UMC1820 Studio Mixer" src="https://github.com/user-attachments/assets/dda757f0-bb63-4e79-baad-fde372be80c9" />

## Documentation

L'application proposant de nombreuses fonctions live et studio, la documentation est découpée en guides courts :

- **[Guide utilisateur complet (`docs/USER_GUIDE.md`)](docs/USER_GUIDE.md)** — Architecture des tranches, chaîne du signal, EQ 5 bandes, Dynamique intégrée (HPF / Gate / Compresseur), Aux Pre/Post, Mute Groups, DCA, Scènes, RTA, Délai d'alignement, Limiteur Master, Enregistrement WAV, Verrouillage console, Plugins AU/VST3/VST2, MIDI et fichiers `.umcset`.
- **[Télécommande iPad, OSC & raccourcis (`docs/REMOTE_AND_OSC.md`)](docs/REMOTE_AND_OSC.md)** — Connexion Wi-Fi iPad/mobile (`port 8080`), adresses OSC UDP (`port 9000`) et raccourcis clavier.
- **[README du crate Rust (`rust-umc1820-mixer/README.md`)](rust-umc1820-mixer/README.md)** — Détails techniques et compilation autonome de la console native.

## Fonctionnalités principales

### Console & routage
- **Jusqu'à 16 tranches d'entrée** : 8 paires stéréo commutables à la volée en 16 tranches mono indépendantes, avec sélecteur d'entrée physique (`In 1..N`, paire stéréo ou `None / Synth`), sortie directe (`To Master`, `Out 1..N` ou `None`), réordonnancement gauche/droite (`◀` / `▶`) et vue par banques (`1–8`, `9–16`, `All`).
- **Bus Auxiliaires (4 stéréo ↔ 8 mono)** : commutables par paire ou globalement, avec sélecteur de sortie physique et bascule **Pre-Fader / Post-Fader (`PRE` / `PST`)** par bus (retours scène vs effets).
- **Tranche Master** : sommation principale, sortie physique, 5 inserts, EQ 5 bandes, Mute, Fader, VU-mètre stéréo, délai d'alignement et limiteur de sécurité (**sans Gain, sans Solo, sans Aux**).
- **Matrice de routage** (console Web) : vue tabulaire complète des départs Aux, du mode Pre/Post et des délais par bus.

### Traitement audio & outils live
- **Pan stéréo** (`-100 % L` à `+100 % R`) sur les tranches Input et Aux (loi de puissance constante en Rust / `StereoPannerNode` en Web Audio).
- **Inversion de phase (`Ø`)** sur chaque tranche d'entrée.
- **Dynamique intégrée par tranche (`DYN`)** sans consommer les 5 slots d'inserts :
  - **HPF (coupe-bas)** : 20–400 Hz
  - **Noise Gate** : seuil `-72..0 dB`, release `10–500 ms` + témoin ouvert/fermé
  - **Compresseur** : seuil `-48..0 dB`, ratio `1:1..12:1`, attack `1–100 ms`, release `20–600 ms`, makeup `0–18 dB` + lecture de réduction de gain (GR)
- **EQ 5 bandes** : 80 Hz (Low Shelf), 400 Hz, **1 kHz (Mid central)**, 2.5 kHz et 10 kHz (High Shelf).
- **4 Mute Groups (`MG1`–`MG4`)** : coupure instantanée de groupes de tranches (badge `M1..M4` et témoin `MG MUTE`).
- **4 groupes DCA/VCA (`DCA 1`–`DCA 4`)** : bandeau repliable avec fader (`-60..+12 dB`) et Mute par groupe.
- **Scènes instantanées** : sauvegarder, rappeler, mettre à jour et supprimer des snapshots du mix (raccourcis clavier `1`–`9` et rappel depuis la télécommande iPad).
- **Analyseur de spectre RTA temps réel** : 64 bandes log en Web Audio (Canvas 2D) et 32 bandes Goertzel en Rust (egui), avec peak hold et fréquence dominante.
- **Délai d'alignement de sortie** (`0–100 ms`, conversion en mètres affichée) sur les bus Aux et le Master.
- **Limiteur de sécurité brickwall sur le Master** : activation et plafond réglable (`-12..0 dB`, défaut `-0.5 dB`).
- **Enregistrement live WAV stéréo du Master** : capture PCM 16 bits directe (téléchargement navigateur côté Web, écriture threadée non bloquante côté Rust).
- **Verrouillage console (`Lock`)** : bloque les clics accidentels sur les faders, mutes, solos, réglages et routages pendant le live.

### Plugins, MIDI, lecteur & sauvegarde
- **5 emplacements d'insert max par tranche** : Apple AudioUnit (`aufx`, `aumf`, `aumu` sur macOS), VST3 et VST2 (macOS & Linux) avec ouverture de la fenêtre graphique native (`NSView` / Cocoa / X11).
- **Entrées MIDI temps réel (CoreMIDI / ALSA)** : sélection du port MIDI et du canal (`OFF`, `OMNI`, `CH 1–16`) par tranche d'entrée.
- **Lecteur MP3 / WAV intégré** : lecture, pause, stop, barre de progression, boucle, volume et routage vers le Master ou n'importe quelle tranche d'entrée.
- **Sauvegarde `.umcset` (format v5)** : sauvegarde JSON complète avec rétrocompatibilité pour les anciens sets (v1–v4).

## Démarrage rapide

### Application native Rust — macOS (CoreAudio + AU / VST3 / VST2)
Prérequis : **Rust (`rustc >= 1.88`)** et **Xcode Command Line Tools** (`xcode-select --install`).

```bash
cd rust-umc1820-mixer

# Vérifier la compilation, les tests et le lint
cargo check && cargo test && cargo clippy -- -D warnings

# Lancer directement en mode release
cargo run --release

# Ou générer le bundle macOS .app avec icône
chmod +x build_macos_app.sh && ./build_macos_app.sh
# (ajouter --universal pour Apple Silicon + Intel)
```

### Application native Rust — Linux (ALSA / PipeWire-JACK + VST3 / VST2)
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

### Console Web interactive (aperçu React / Web Audio)
```bash
npm install
npm run dev
```

## Structure du dépôt

```text
.
├── docs/
│   ├── USER_GUIDE.md          # Guide utilisateur complet
│   └── REMOTE_AND_OSC.md      # Télécommande iPad, OSC & raccourcis
├── rust-umc1820-mixer/        # Console native Rust (eframe/egui + cpal)
│   ├── src/audio/             # Moteur temps réel, DSP, MIDI, lecteur, plugins
│   ├── src/remote/            # Serveur HTTP/WebSocket iPad + OSC UDP
│   └── src/ui/                # Interface egui, éditeurs natifs, dialogues
└── src/                       # Console Web interactive & explorateur du projet Rust
```
