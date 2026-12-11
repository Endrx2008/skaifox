# skaifox-memory: SKAI per Firefox e SKAI_ Memory

SKAI_ Memory (`/var/lib/skai/SKAI_ Memory`, installata con **sk_notes**) è la memoria condivisa da tutte le
app SKAI. Un componente aggiuntivo di Firefox non può leggere file da solo, quindi usa questo piccolo
programma, un *native messaging host*: Firefox lo avvia quando il componente `skai@skorpion` ha bisogno
della memoria. *English: [README.md](README.md).*

* **Prima di una risposta:** SKAI cerca ciò che le altre app SKAI sanno del tuo messaggio e lo passa al modello.
* **Dopo una risposta:** un breve appunto dello scambio viene salvato in `plugins/skaifox/chat-<date>.md`.
  Come ogni app SKAI, skaifox può modificare solo le proprie note (`plugins/skaifox.md`, `plugins/skaifox/`).

| File | Installato come |
|---|---|
| `skaifox-memory-host` | `/usr/lib/skai/skaifox-memory-host` |
| `skaifox_memory.json` | `/usr/lib/mozilla/native-messaging-hosts/skaifox_memory.json` |
| `skai-app.json` | `/usr/share/skorpion-suite/apps.d/skaifox.json` (elenca il componente in SKAI Manager, che poi scrive la scelta del modello in `~/.mozilla/managed-storage/skai@skorpion.json`) |

Installazione: il file `skaifox-memory_<version>_all.deb` della release (Debian), il suo
`skaifox-memory-<version>-1-any.pkg.tar.zst` (Arch: `sudo pacman -U`), `packaging/arch/PKGBUILD`, oppure `sudo sh native/install.sh` dai sorgenti. Per scrivere nella memoria l'utente deve essere nel
gruppo `skai` (`sudo usermod -aG skai <user>`, poi bisogna rifare il login). Senza il programma nativo o senza
sk_notes il componente funziona esattamente come prima, solo senza la memoria condivisa (quando il programma
manca, il pannello lo dice una volta).

Protocollo (una richiesta, una risposta): `{"op":"ping"}`, `{"op":"recall","query":…}` → `{"text":…}`,
`{"op":"remember","question":…,"reply":…}` → `{"saved":true|false}`.
