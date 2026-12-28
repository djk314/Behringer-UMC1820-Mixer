# Télécommande iPad / Mobile, OSC & Raccourcis

La console native Rust embarque deux serveurs réseau locaux démarrés automatiquement :

| Protocole | Port par défaut | Utilisation |
| --- | --- | --- |
| **HTTP + WebSocket** | `8080` *(repli `8080–8090`)* | Interface tactile Safari sur iPad / smartphone |
| **OSC (UDP)** | `9000` *(repli `9000–9010`)* | TouchOSC, Lemur, contrôleurs hardware/logiciels |

---

## 1. Connexion depuis un iPad ou smartphone

1. Assurez-vous que l'ordinateur et l'iPad sont sur le **même réseau Wi-Fi**.
2. Dans la console native Rust, ouvrez le menu **`iPad / OSC ●`**.
3. Cliquez sur l'adresse affichée (ex. `http://192.168.1.42:8080`) pour la copier.
4. Ouvrez cette URL dans **Safari** (ou tout navigateur mobile) et ajoutez-la à l'écran d'accueil si besoin.

> **Interface volontairement épurée sur iPad** : pour limiter les erreurs en live, la télécommande affiche les faders, VU-mètres, Mute/Solo, Gain, Pan, Inversion de phase (`Ø`), EQ 5 bandes, envois Aux, bypass/paramètres d'inserts, lecteur audio, **Lock**, **Mute Groups (`MG1–4`)**, bandeau **DCA** repliable et sélecteur de **Scènes**. Les réglages de structure (mono/stéréo, routages matériels I/O et ports MIDI) restent sur la console principale.

En cas de souci d'accès, vérifiez que le pare-feu macOS/Linux autorise les connexions entrantes sur le port `8080` (TCP) et `9000` (UDP).

---

## 2. Référence OSC (UDP port `9000`)

Les numéros de tranches sont **1-indexés** :
- `1..16` : tranches d'entrée (`IN`)
- `17..24` : bus auxiliaires (`AUX`)
- `25` ou `master` : bus Master

### Tranches

| Adresse OSC | Valeur (`float`) | Effet |
| --- | --- | --- |
| `/strip/{n}/volume` | `0.0` à `1.0` | Fader linéarisé de `-60 dB` à `+12 dB` |
| `/strip/{n}/volume_db` | `-60.0` à `+12.0` | Fader direct en dB |
| `/strip/{n}/gain` | `-12.0` à `+24.0` | Gain d'entrée en dB (Inputs) |
| `/strip/{n}/mute` | `> 0.5` = ON | Active / désactive le Mute |
| `/strip/{n}/solo` | `> 0.5` = ON | Active / désactive le Solo (hors Master) |
| `/strip/{n}/aux/{1..8}` | `0.0` à `1.0` | Niveau d'envoi vers le bus Aux `1..8` |
| `/strip/{n}/eq/{band}` | `-15.0` à `+15.0` | Gain EQ en dB (`band` = `low`, `low_mid`, `mid`, `high_mid`, `high`) |

Exemples :
- `/strip/1/volume 0.833` → met `IN 1` à `0 dB`
- `/strip/master/volume_db -3.0` → met le Master à `-3.0 dB`
- `/strip/2/eq/mid 2.5` → +2.5 dB à 1 kHz sur `IN 2`
- `/strip/4/aux/1 0.6` → envoie `IN 4` à 60 % vers Aux 1

### Lecteur MP3 / WAV

| Adresse OSC | Effet |
| --- | --- |
| `/player/play` | Lance la lecture |
| `/player/pause` | Met en pause |
| `/player/stop` | Stoppe et remet au début |

---

## 3. Raccourcis clavier (Console principale)

| Touche | Action |
| --- | --- |
| `1` à `9` | Rappelle instantanément la scène `1` à `9` *(inactif si la console est verrouillée ou si le curseur est dans un champ texte)* |
