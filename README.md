# skaifox: SKAI for Firefox

A Firefox add-on of [Skorpion OS](https://github.com/Endrx2008/skorpion_os): **SKAI** in a sidebar that
can search the web, open and read pages and run small workflows of tabs for you.
*Italiano: [README.it.md](README.it.md).*

## Versions in Skorpion OS

Skorpion OS includes this add-on, but each ISO carries the version that was ready when the ISO was built,
so the one in this repository may be newer. The updates reach Skorpion OS with its next version; you
can also install the latest release yourself at any time, as described below.

## Install

Download `skai@skorpion.xpi` from the [latest release](https://github.com/Endrx2008/skaifox/releases/latest)
(signed by Mozilla), then in Firefox open **Add-ons and themes → gear icon → Install Add-on From File**
and select it. Needs Firefox 109 or newer.

Open or close the sidebar with the SKAI button in the toolbar (the scorpion icon), or **View → Sidebar → SKAI**. The
sidebar speaks Firefox's language (English or Italian); SKAI answers in the language you write in.

## How it works

You write in the sidebar; SKAI answers with a JSON action that the add-on checks and runs:

| Action | Does |
|---|---|
| `reply_chat` | answers in the chat |
| `search` | searches Google, DuckDuckGo or Brave in a new tab |
| `open_tab` / `navigate` | opens a site in a new tab / in the current one |
| `read_page` | reads and summarises a page |
| `close_tab` | closes the tabs of a topic |
| `notify` | shows a notification |
| `workflow` | several of the above, one after the other |

Tabs opened by SKAI are grouped by topic (at most 10).

## SKAI

The add-on talks to the local Ollama (`http://localhost:11434`). It has no model selector: the model is
chosen only in SKAI Manager (Alt + F9), which also switches the SKAI features on and off. SKAI Manager writes
its choice in the managed storage of Firefox (`~/.mozilla/managed-storage/skai@skorpion.json`), the add-on
reads it when Firefox starts: after a change in SKAI Manager, close and reopen Firefox. Without a choice
(no such file) the add-on picks the installed chat model with the most parameters, never an embedding model.
Without Ollama, without a model or with the AI turned off the sidebar shows the same "AI features are disabled"
message as every SKAI tool. There is no time limit on an answer: a slow model only gets a notice and a **Stop** button.
Nothing leaves the computer except the searches and pages you or SKAI open. In Skorpion OS Ollama and its
model come from the SKAI setup wizard.

## Shared memory (SKAI_ Memory)

Like the other SKAI apps, SKAI for Firefox uses **SKAI_ Memory**, the memory shared by every SKAI app (it
comes with [sk_notes](https://github.com/Endrx2008/sk_notes)). Before answering, SKAI looks up what the other
apps know about your message (for example an appointment SKAI saw in sk_mail); after answering, it keeps a
short record of the exchange in its own notes (`plugins/skaifox/`), which the other apps can read.

A Firefox add-on cannot read files by itself, so this needs the small package **skaifox-memory**
(`skaifox-memory_<version>_all.deb` in the release for Debian, `skaifox-memory-<version>-1-any.pkg.tar.zst`
for Arch, `packaging/arch/PKGBUILD` to build it yourself, or `sudo sh native/install.sh`): see [native/README.md](native/README.md). To write in the memory the user must
be in the group `skai`. Without the package or without sk_notes the add-on works exactly as before; a missing package is said once in the panel.

## Development

Load the source without packing it: `about:debugging` → **This Firefox** → **Load Temporary Add-on** →
`manifest.json` of this repository.

```sh
python3 tools/build_xpi.py      # → dist/skai@skorpion.xpi (unsigned)
sh tools/build_deb.sh           # → dist/skaifox-memory_<version>_all.deb
```

Regular Firefox installs only add-ons signed by Mozilla: the release `.xpi` is the signed one (for
example `npx web-ext sign --channel=unlisted` with your addons.mozilla.org API keys).

| Path | What it is |
|---|---|
| `manifest.json` | WebExtension manifest (version 2) |
| `src/shared/constants.js` | Ollama address, timeouts, system prompt, search engines |
| `src/shared/ollama.js` | Ollama client (model choice, streaming) |
| `src/shared/memory.js` | SKAI_ Memory through the native host |
| `src/background/background.js` | runs the actions, keeps the history |
| `src/content/content.js` | reads the pages |
| `src/sidebar/` | the sidebar |
| `_locales/en`, `_locales/it` | the texts of the add-on |
| `native/` | the native messaging host `skaifox-memory-host`, its Firefox manifest and `skai-app.json` (the SKAI Manager descriptor) |
| `tools/build_xpi.py` | builds the `.xpi` |
| `tools/build_deb.sh`, `packaging/arch/` | build the `skaifox-memory` package (Debian / Arch) |
| `.github/workflows/arch-package.yml` | builds the Arch package with makepkg and attaches it to each release |

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). © 2026 Enrico Miot (EndrX), founder and maintainer of Skorpion OS.
