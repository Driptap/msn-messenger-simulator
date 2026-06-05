# MSN Messenger Simulator 🦋 (party edition)

A nostalgic, Windows-XP-era MSN Messenger you actually chat in — every buddy is
powered by a small **local** LLM prompted to talk like a mid-2000s UK teenager
(`lol`, `brb`, `:P`, `</3`, the works). The party theme is **emo**, so they're all
going through a phase. Built for a millennial birthday party.

## Run it

```bash
bash start.sh
```

That single command will:
1. Check for `python3` and `curl`
2. Install **Ollama** if it's missing (Homebrew cask on macOS, official script on Linux)
3. Start the Ollama server
4. Download the LLM (one time — ~2 GB for the default)
5. Launch the web UI **fullscreen (kiosk)** and wait

Then **click any buddy** in the contact list to open a chat. Try the **Nudge**
button, the **Start menu** (Solitaire, LimeWire), and wait around — the buddies
will message *you* first every so often. 😈

Runs on macOS and Debian/Ubuntu Linux. Comfortable on a Ryzen APU laptop with
16 GB shared RAM. On Linux, if no browser is installed, it will install Chromium
for you (via `apt-get`, needs sudo) so kiosk mode works out of the box.

**To quit:** press `Ctrl+C` in the terminal (shuts down the browser, web server,
and Ollama). To leave kiosk fullscreen: `Cmd+Q` (macOS) / `Ctrl+W` (Linux).

## Config (optional)

```bash
MSN_MODEL=llama3.2:3b  MSN_PORT=8765  MSN_KIOSK=0  bash start.sh
```

- `MSN_MODEL` — any Ollama model. Default **`llama3.2:3b`** (~2 GB) — a good balance
  of speed and in-character comedy that runs comfortably on a Ryzen APU. Faster/smaller
  if it's still laggy: **`gemma2:2b`** (~1.6 GB, fastest, great character). Slower but
  richer if you've got the patience: `llama3.1:8b` (~4.9 GB). Any model works — replies
  are sanitised server-side so they render cleanly whichever you pick.
- `MSN_PORT` — web UI port. Default `8765`. (Change it if you hit "port in use".)
- `MSN_KIOSK` — `1` (default) launches a Chromium-based browser in fullscreen kiosk.
  Set `MSN_KIOSK=0` to just open a normal browser window instead.
- `MSN_RES` — force a screen resolution for the console kiosk, e.g.
  `MSN_RES=1920x1080`. Use this if the kiosk only fills part of the screen (the
  bare X server picked a smaller mode than the panel). Default auto-detects native.
- `MSN_SCALE` — UI zoom (Chromium device-scale-factor). Default `1.5`. Bump to
  `2` or `2.5` to make everything bigger on a big/hi-res screen, or `1` for native.

> **Speed vs quality:** on a Ryzen APU (CPU/iGPU inference) the default 3B replies in
> a few seconds — the "is typing…" indicator covers it. `gemma2:2b` is faster still;
> `llama3.1:8b` is richer but noticeably slower.

> **Kiosk on Linux:** **Debian** ships a native `chromium` `.deb` that works great
> for kiosk (the script auto-installs it if needed). On **Ubuntu**, the default
> Chromium is a *snap* and is sandboxed — it can choke on the throwaway profile, so
> prefer **Google Chrome** (`.deb` from google.com/chrome) there, or run with
> `MSN_KIOSK=0` and press F11.

## Boot straight into it (kiosk appliance — Linux)

Turn a spare laptop into a dedicated MSN machine that boots directly into the
fullscreen kiosk — no desktop required.

Recommended one-time setup on the party laptop:

```bash
bash start.sh                         # 1. run once: installs deps (enter sudo pw once)
                                      #    Ctrl+C to quit once you've seen it work
bash start.sh --install-autostart     # 2. install the kiosk service (+ passwordless)
sudo systemctl start msn-kiosk        # 3. test it now (or just reboot)
sudo reboot                           #    ...boots straight into MSN, no prompts
bash start.sh --uninstall-autostart   # undo all of it later
```

`--install-autostart` works on a **headless Debian (no desktop environment)** — it
installs a **systemd service** (`msn-kiosk.service`) that:
- Takes over **tty1** with a real login session (`PAMName=login` → gets a logind seat,
  so it can start X with **no desktop environment**). It `Conflicts` with the tty1
  login prompt so they don't fight, and `Restart=always` keeps it up.
- Runs `start.sh`, which (no `$DISPLAY`) **starts its own X server** via `xinit` + a
  tiny window manager and launches the browser in kiosk.
- Bakes in your chosen `MSN_MODEL` / `MSN_SCALE` / `MSN_RES`, e.g.
  `MSN_SCALE=2 bash start.sh --install-autostart` makes the appliance UI bigger.

It also (**removes all passwords**):
- **Passwordless sudo** for your user (`/etc/sudoers.d/msn-kiosk`, validated with
  `visudo`) — no prompts, self-provisions. (Dedicated kiosk machine only — `NOPASSWD: ALL`.)
- Makes **logind ignore the lid + idle** so a closed laptop keeps running.

Check it's working: `journalctl -u msn-kiosk -b` (or `-f` to follow live).

**The screen stays on.** Every run blocks display blanking, screensaver, DPMS,
idle-suspend and lid-close suspend (via `xset` + `systemd-inhibit` on Linux,
`caffeinate` on macOS). `--install-autostart` also makes logind permanently ignore
the lid + idle so a closed-lid laptop keeps running the party.

The first run installs everything needed to run Chromium on a bare console —
`xserver-xorg`, `xinit`, `xserver-xorg-legacy`, **`matchbox-window-manager`** (so
`--kiosk` fills the whole screen instead of half), `x11-utils`,
**`fonts-noto-color-emoji`** (so the 🦋 and emoticons aren't tofu boxes),
`fonts-liberation`, `dbus-x11`, and `pulseaudio` — but only the bits that are
actually missing, so later (offline) boots don't touch `apt`. Needs `sudo` on
that first setup run.

> Assumes a `bash` login shell and a systemd Debian/Ubuntu. To exit the kiosk at
> any time, press `Ctrl+C` on the console.

## Features

- 8 emo-themed UK buddies, each a comedic caricature with their own arc
- Buddies message you first on a ~10-minute timer (max 2 chat windows on screen)
- Nudges (with screen shake + sound), winks, emoticons, synthesized retro sounds
- Working **Start menu** → **Solitaire** (full Klondike) and **LimeWire**
  (fake P2P: dodgy search results + slow 56k downloads + virus gags)
- In-browser XP dialogs (no native popups — important in kiosk)

## The buddies

Edit `personas.json` to add/rename buddies or tweak personalities. Each contact
has a `name` (screen name), a `psm` (personal status message) and a `personality`
paragraph that becomes that buddy's system prompt. The shared emo/era/style prompt
lives in `server.py`. Restart to pick up changes.

## How it works

- `start.sh` — checks deps, installs/starts Ollama, pulls the model, launches everything
- `server.py` — stdlib-only Python server: serves the UI and proxies `/api/chat`
  to Ollama, building each buddy's system prompt (persona + era + emo + style + direction)
- `web/` — the MSN/XP look-alike UI: chat client, `solitaire.js`, `limewire.js`

No frameworks, no `pip install`, no build step — just Python 3 + Ollama.
