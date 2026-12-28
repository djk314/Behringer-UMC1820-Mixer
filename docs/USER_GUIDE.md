# Guide utilisateur — UMC1820 Studio Mixer

Ce guide explique comment configurer et utiliser les fonctions studio et live de **UMC1820 Studio Mixer** (console native **Rust** et console **Web**).

---

## 1. Vue d'ensemble des tranches

La console gère **25 tranches** au maximum :

| Type | Nombre | Rôle |
| --- | --- | --- |
| **Inputs (`IN`)** | 8 paires stéréo ↔ 16 mono | Micros, instruments ligne, synthés MIDI ou lecteur MP3/WAV |
| **Aux (`AUX`)** | 4 paires stéréo ↔ 8 mono | Retours scène (IEM / wedges), effets parallèles, sous-groupes ou sorties zones |
| **Master** | 1 bus stéréo | Sommation principale (pas de Gain, pas de Solo, pas d'envois Aux) |

### Basculer Stéréo ↔ Mono
- **Sur une tranche** : bouton `Stereo → Mono` / `Mono → Stereo` (Inputs) ou `Split Mono` / `Link Stereo` (Aux).
- **Globalement** : menu `Audio` → `Inputs: 8 Stereo → 16 Mono` ou `Aux: 4 Stereo → 8 Mono`.
- Utilisez le sélecteur de **banque** (`IN: 1–8`, `IN: 9–16`, `IN: 1–16 (All)`) pour garder un affichage lisible en mode 16 tranches mono.

### Réordonner les tranches
Sur chaque tranche d'entrée, les flèches `◀` et `▶` permettent de déplacer la tranche à gauche ou à droite sans changer son numéro de routage matériel.

---

## 2. Chaîne du signal (par tranche)

Dans l'ordre de traitement temps réel (sans allocation mémoire dans le moteur Rust) :

1. **Entrée physique / Audio** (`In 1..N`, paire stéréo ou `None / Synth` pour un instrument virtuel MIDI).
2. **Gain d'entrée** (`-12 dB` à `+24 dB`, tranches Input uniquement).
3. **Inversion de phase `Ø`** (180°, tranches Input uniquement — utile pour corriger une annulation de phase entre deux micros).
4. **Dynamique intégrée (`DYN`)** : **HPF** → **Noise Gate** → **Compresseur**.
5. **Inserts (5 max)** : plugins AU / VST3 / VST2 en série, avec case **Bypass** par slot.
6. **EQ 5 bandes** : `LO` (80 Hz), `LM` (400 Hz), `MID` (1 kHz, bouton central), `HM` (2.5 kHz), `HI` (10 kHz).
7. **Prise Pre-Fader Aux** : pour les bus configurés en `PRE` (après Mute/Solo, avant fader et DCA).
8. **Fader de volume** (`-60 dB / -∞` à `+12 dB`) + **multiplicateur DCA** (si la tranche appartient à un groupe DCA).
9. **Prise Post-Fader Aux** : pour les bus configurés en `PST`.
10. **Pan stéréo** (`L100` … `C` … `R100`, Inputs et Aux).
11. **Délai d'alignement** (`0–100 ms`, Aux et Master uniquement).
12. **Limiteur de sécurité Master** (Master uniquement).

---

## 3. Dynamique intégrée (`DYN`)

Cliquez sur **`DYN`** (Input) ou **`DYN / DLY`** (Aux / Master) pour ouvrir la fenêtre dédiée. Elle ne consomme **aucun** des 5 emplacements d'insert.

- **HPF (High-Pass Filter)** : activez-le sur les voix et instruments aigus (ex. 80–120 Hz) pour nettoyer le rumble et l'effet de proximité.
- **Noise Gate** : coupe automatiquement les bruits de fond sous le seuil (`-72` à `0 dB`) avec temps de relâchement (`10–500 ms`). Un témoin rouge indique quand la gate est fermée.
- **Compresseur** : seuil (`-48` à `0 dB`), ratio (`1:1` à `12:1`), attack (`1–100 ms`), release (`20–600 ms`) et gain de compensation (`0–18 dB`). L'indicateur **GR** affiche la réduction de gain en dB.
- **Assignations** : coches **Mute Groups (`MG1`–`MG4`)** et choix du groupe **DCA (`None`, `DCA 1`–`DCA 4`)**.
- **Délai d'alignement (Aux / Master)** : de `0` à `100 ms`, avec conversion approximative en distance acoustique (`1 ms ≈ 0,343 m`).
- **Bascules globales Pre/Post (Inputs)** : accès rapide à l'état `PRE` / `PST` des 8 bus Aux.

---

## 4. Auxiliaires Pre-Fader vs Post-Fader

Sous chaque potentiomètre d'envoi Aux figure un bouton **`PRE` / `PST`** (et aussi dans l'en-tête de chaque colonne de la **Matrice de routage** sur la console Web) :

- **`PRE` (Pre-Fader — bleu)** : le niveau envoyé au bus ne dépend pas du fader principal de la tranche. Par défaut sur **Aux 1–4** (idéal pour les retours scène musiciens / IEM).
- **`PST` (Post-Fader — ambre)** : le niveau envoyé suit le fader principal et le DCA. Par défaut sur **Aux 5–8** (idéal pour les réverbes, délais et enregistrements parallèles).

---

## 5. Barre de contrôle Live

Située juste sous la barre de menus :

### Verrouillage console (`Lock` / `LOCKED`)
Empêche toute fausse manipulation en live : les faders, mutes, solos, gains, pans, EQ, envois Aux, routages, MIDI, bypass d'inserts et boutons de scènes sont désactivés tant que la console est verrouillée. L'affichage RTA et l'arrêt/démarrage d'enregistrement restent accessibles.

### Mute Groups (`MG1`–`MG4`)
1. Ouvrez `DYN` sur chaque tranche concernée et cochez `MG1`, `MG2`, `MG3` ou `MG4`.
2. Un badge `M1..M4` apparaît en haut de la tranche.
3. Cliquez sur `MG1`–`MG4` dans la barre live pour couper ou réactiver instantanément tout le groupe (les tranches affichent alors `MG MUTE`).

### Groupes DCA / VCA (`DCA ▼`)
Déplie un bandeau contenant 4 faders (`-60..+12 dB`) et 4 boutons Mute (`M`). Un DCA contrôle proportionnellement le niveau final de toutes les tranches qui lui sont assignées (badge `D1..D4`), sans modifier leurs propres faders.

### Scènes (Snapshots)
- **Créer** : saisissez un nom et cliquez sur **`+`**.
- **Rappeler** : cliquez sur le bouton numéroté **`1`–`9`** (ou appuyez sur les touches clavier **`1`–`9`** hors champ texte et hors mode `LOCKED`).
- **Mettre à jour** : cliquez sur **`Upd`** pour écraser la scène active avec le mix courant.
- **Supprimer** : cliquez sur **`Del`**.

> Une scène mémorise les faders, gains, pans, inversions de phase, mutes, solos, EQ, dynamique, envois Aux, mode Pre/Post, Mute Groups, DCA, délais d'alignement et limiteur Master.

### Limiteur de sécurité Master (`LIM ON / OFF`)
Protège les enceintes et les oreilles contre les pics soudains sur la sortie Master.
- Activé par défaut avec un plafond (**Ceiling**) à **`-0.5 dB`** (réglable de `-12.0` à `0.0 dB`).

### Analyseur de spectre RTA (`RTA`)
Ouvre une fenêtre redimensionnable affichant le spectre fréquentiel logarithmique (`20 Hz – 20 kHz`) du bus Master en temps réel avec :
- Gradient vert → ambre → rouge selon le niveau
- Barre blanche de **peak hold** à descente lente
- Lecture de la fréquence dominante et de son niveau en dB

### Enregistrement WAV stéréo du Master (`● REC WAV`)
- Enregistre la sortie stéréo du bus Master en **PCM 16 bits `.wav`**.
- **Sur la console native Rust** : ouvre la boîte de dialogue pour choisir le fichier destination ; l'écriture se fait dans un thread dédié (zéro impact sur le thread audio temps réel) et l'en-tête WAV est finalisé proprement à l'arrêt.
- **Sur la console Web** : télécharge automatiquement le fichier `.wav` dès que vous cliquez sur Stop.

---

## 6. Plugins (AU / VST3 / VST2) & MIDI

- Chaque tranche dispose de **5 slots d'insert**.
- Cliquez sur `+ Slot N` pour rechercher et charger un plugin système (filtrable par `All`, `AU`, `VST3`, `VST2`).
- Cliquez sur un slot occupé pour ouvrir l'éditeur natif (`GUI`) ou éditer la liste des paramètres.
- **MIDI (tranches Input uniquement)** : activez et rescannez les ports dans le menu `MIDI`, puis choisissez le port (`All`, `None` ou port précis) et le canal (`OFF`, `OMNI`, `CH 1–16`) en haut de chaque tranche.

---

## 7. Lecteur MP3 / WAV & fichiers `.umcset`

- **Lecteur audio** : menu `View` → `Show MP3/WAV Player`. Permet de lire des boucles ou playbacks vers le **Master** ou directement dans une tranche d'entrée (pour lui appliquer EQ, dynamique, inserts et Aux).
- **Sauvegarde `.umcset` (v5)** : menu `File` → `Save Set` / `Load Set`. Contient toutes les tranches, routages, plugins + paramètres, dynamique, Mute Groups, DCA, scènes, Pre/Post Aux, limiteur Master et état du lecteur.
- **Rétrocompatibilité** : les anciens sets v1, v2, v3 et v4 s'ouvrent normalement avec des valeurs par défaut sûres pour les nouveaux paramètres.
