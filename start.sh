#!/usr/bin/env bash
# =====================================================================
#  MSN Messenger Simulator  —  one-command launcher (macOS + Debian/Ubuntu)
#  Usage:   bash start.sh
#  Config:  MSN_MODEL=qwen2.5:3b  MSN_PORT=8765  bash start.sh
# =====================================================================
set -euo pipefail

cd "$(dirname "$0")"
HERE="$(pwd -P)"

MODEL="${MSN_MODEL:-llama3.2:3b}"
PORT="${MSN_PORT:-8765}"
MSN_RES="${MSN_RES:-}"          # optional: force a resolution, e.g. MSN_RES=1920x1080
MSN_SCALE="${MSN_SCALE:-1.5}"   # UI zoom; bump to 2 or 2.5 to make everything bigger
OLLAMA_API="http://127.0.0.1:11434"

c_blue=$'\033[1;36m'; c_grn=$'\033[1;32m'; c_yel=$'\033[1;33m'; c_red=$'\033[1;31m'; c_off=$'\033[0m'
say()  { printf "%s\n" "${c_blue}::${c_off} $*"; }
ok()   { printf "%s\n" "${c_grn}ok${c_off} $*"; }
warn() { printf "%s\n" "${c_yel}!!${c_off} $*"; }
die()  { printf "%s\n" "${c_red}xx${c_off} $*" >&2; exit 1; }

OS="$(uname -s)"

usage() {
  cat <<EOF
MSN Messenger Simulator — launcher

  bash start.sh                       run it (installs deps, launches kiosk fullscreen)
  MSN_KIOSK=0 bash start.sh           run in a normal browser window instead
  MSN_MODEL=llama3.2:3b bash start.sh use a smaller/faster model
  MSN_PORT=8780 bash start.sh         use a different port

  bash start.sh --install-autostart   boot this machine straight into MSN (Linux)
  bash start.sh --uninstall-autostart undo the autostart
  bash start.sh --help                show this
EOF
}

# --- Boot-to-kiosk: a systemd service that owns tty1 (works with NO desktop env) ---
remove_old_profile_launcher() {
  # clean up the old shell-profile based launcher from any earlier install
  for f in "$HOME/.bash_profile" "$HOME/.bash_login" "$HOME/.profile"; do
    [ -f "$f" ] && sed -i '/# >>> msn-messenger kiosk autostart >>>/,/# <<< msn-messenger kiosk autostart <<</d' "$f" 2>/dev/null || true
  done
  sudo rm -f /etc/systemd/system/getty@tty1.service.d/override.conf 2>/dev/null || true
  sudo rmdir /etc/systemd/system/getty@tty1.service.d 2>/dev/null || true
}

install_autostart() {
  [ "$OS" = "Linux" ] || die "--install-autostart is Linux only."
  command -v systemctl >/dev/null 2>&1 || die "this needs systemd (systemctl not found)."
  [ "$(id -u)" -ne 0 ] || die "run this as your normal user (it uses sudo when needed), not with sudo."
  local user; user="$(id -un)"

  # passwordless: no sudo prompts (so the appliance can self-provision unattended)
  say "enabling passwordless sudo for '$user' (dedicated kiosk machine)..."
  echo "$user ALL=(ALL) NOPASSWD: ALL" | sudo tee /etc/sudoers.d/msn-kiosk >/dev/null
  sudo chmod 0440 /etc/sudoers.d/msn-kiosk
  if ! sudo visudo -cf /etc/sudoers.d/msn-kiosk >/dev/null 2>&1; then
    sudo rm -f /etc/sudoers.d/msn-kiosk
    warn "passwordless-sudo entry was invalid and was removed (sudo left untouched)."
  fi

  # keep the screen on forever: tell logind to ignore the lid + idle
  say "disabling lid/idle suspend so the screen never sleeps..."
  sudo mkdir -p /etc/systemd/logind.conf.d
  sudo tee /etc/systemd/logind.conf.d/msn-kiosk.conf >/dev/null <<EOF
[Login]
HandleLidSwitch=ignore
HandleLidSwitchExternalPower=ignore
HandleLidSwitchDocked=ignore
IdleAction=ignore
EOF

  remove_old_profile_launcher

  # A systemd service that takes over tty1 with a real login session (PAMName=login
  # gives it a logind seat so it can start X) — no desktop environment needed.
  say "installing the kiosk systemd service (model=$MODEL, scale=$MSN_SCALE)..."
  sudo tee /etc/systemd/system/msn-kiosk.service >/dev/null <<EOF
[Unit]
Description=MSN Messenger party kiosk
After=systemd-user-sessions.service getty@tty1.service network-online.target
Wants=network-online.target
Conflicts=getty@tty1.service
StartLimitIntervalSec=0

[Service]
Type=simple
User=$user
WorkingDirectory=$HERE
PAMName=login
TTYPath=/dev/tty1
StandardInput=tty
StandardOutput=journal
StandardError=journal
UtmpIdentifier=tty1
UtmpMode=user
Environment=MSN_MODEL=$MODEL
Environment=MSN_SCALE=$MSN_SCALE
Environment=MSN_RES=$MSN_RES
ExecStart=/bin/bash $HERE/start.sh
Restart=always
RestartSec=3
TTYReset=yes
TTYVHangup=yes

[Install]
WantedBy=multi-user.target
EOF
  sudo systemctl daemon-reload
  sudo systemctl disable getty@tty1.service >/dev/null 2>&1 || true
  sudo systemctl enable msn-kiosk.service >/dev/null 2>&1
  ok "kiosk service installed + enabled."
  say "REBOOT to boot straight into MSN (or test now: sudo systemctl start msn-kiosk)."
  say "logs: journalctl -u msn-kiosk -b   |   undo: bash start.sh --uninstall-autostart"
}

uninstall_autostart() {
  [ "$OS" = "Linux" ] || die "--uninstall-autostart is Linux only."
  [ "$(id -u)" -ne 0 ] || die "run this as your normal user, not with sudo."
  say "removing kiosk service + config..."
  sudo systemctl disable --now msn-kiosk.service >/dev/null 2>&1 || true
  sudo rm -f /etc/systemd/system/msn-kiosk.service
  sudo rm -f /etc/systemd/logind.conf.d/msn-kiosk.conf
  sudo rm -f /etc/sudoers.d/msn-kiosk
  remove_old_profile_launcher
  sudo systemctl enable getty@tty1.service >/dev/null 2>&1 || true
  sudo systemctl daemon-reload
  ok "autostart removed. reboot to return to a normal login."
}

case "${1:-}" in
  --install-autostart)   install_autostart; exit 0 ;;
  --uninstall-autostart) uninstall_autostart; exit 0 ;;
  -h|--help|help)        usage; exit 0 ;;
  "")                    : ;;
  *)                     die "unknown option '$1' — try: bash start.sh --help" ;;
esac

cat <<'BANNER'
   __  __ ___ _  _   __  __
  |  \/  / __| \| | |  \/  |___ ______ ___ _ _  __ _ ___ _ _
  | |\/| \__ \ .` | | |\/| / -_|_-<_-</ -_) ' \/ _` / -_) '_|
  |_|  |_|___/_|\_| |_|  |_\___/__/__/\___|_||_\__, \___|_|
        .: party edition :.                    |___/   :)
BANNER

# ---------------------------------------------------------------------
# 1. Python check
# ---------------------------------------------------------------------
command -v python3 >/dev/null 2>&1 || die "python3 is required but not found. Install Python 3."
ok "python3 found"

# curl is used for setup + health checks
if ! command -v curl >/dev/null 2>&1; then
  [ "$OS" = "Linux" ] && die "curl is required. install it first:  sudo apt-get install -y curl"
  die "curl is required but not found."
fi

# preflight: make sure we're in a complete project folder (not a partial clone / wrong dir)
for f in server.py personas.json web/index.html web/app.js; do
  [ -f "$f" ] || die "can't find '$f'. run this from inside the cloned project folder:  bash start.sh"
done
ok "project files present"

# ---------------------------------------------------------------------
# 2. Ensure Ollama is installed
# ---------------------------------------------------------------------
if ! command -v ollama >/dev/null 2>&1; then
  warn "Ollama not found — installing it now..."
  case "$OS" in
    Darwin)
      if command -v brew >/dev/null 2>&1; then
        # NOTE: use the cask (prebuilt app w/ the llama-server runner).
        # The `ollama` *formula* ships only the Go binary and fails at runtime.
        # --appdir=~/Applications avoids a sudo/admin password prompt.
        brew install --cask ollama-app --appdir="$HOME/Applications"
      else
        die "Homebrew not found. Install Ollama from https://ollama.com/download then re-run, or install Homebrew (https://brew.sh)."
      fi
      ;;
    Linux)
      # Official installer: ships the prebuilt binary + runner for x86_64/arm64.
      # (Ollama isn't in apt, so this is the supported path on Ubuntu/Debian.)
      curl -fsSL https://ollama.com/install.sh | sh
      ;;
    *) die "Unsupported OS: $OS. Install Ollama manually from https://ollama.com" ;;
  esac
fi
ok "ollama installed ($(ollama --version 2>/dev/null | head -1 || echo present))"

# ---------------------------------------------------------------------
# 3. Make sure the Ollama server is running
# ---------------------------------------------------------------------
ollama_up() { curl -s -o /dev/null -m 2 "${OLLAMA_API}/api/tags"; }

OLLAMA_PID=""
if ! ollama_up; then
  say "starting ollama server in the background..."
  ollama serve >/tmp/msn-ollama.log 2>&1 &
  OLLAMA_PID=$!
  for _ in $(seq 1 30); do ollama_up && break; sleep 1; done
  ollama_up || die "Ollama server didn't come up. See /tmp/msn-ollama.log"
fi
ok "ollama server is up"

# ---------------------------------------------------------------------
# 4. Pull the model (skips download if already present)
# ---------------------------------------------------------------------
if ollama list 2>/dev/null | awk '{print $1}' | grep -qx "$MODEL"; then
  ok "model '$MODEL' already downloaded"
else
  say "downloading model '$MODEL' (this is the big one-time download)..."
  ollama pull "$MODEL" || die "couldn't download model '$MODEL'. check your internet and re-run. (or pick a smaller one: MSN_MODEL=llama3.2:3b bash start.sh)"
  ok "model ready"
fi

# warm the model so the first chat isn't slow
say "warming up the model..."
curl -s "${OLLAMA_API}/api/generate" -d "{\"model\":\"$MODEL\",\"prompt\":\"hi\",\"stream\":false,\"options\":{\"num_predict\":1}}" >/dev/null 2>&1 || true

# ---------------------------------------------------------------------
# 5. Launch the web UI
# ---------------------------------------------------------------------
cleanup() {
  [ -n "${BROWSER_PID:-}" ] && kill "$BROWSER_PID" 2>/dev/null || true
  [ -n "${SERVER_PID:-}" ] && kill "$SERVER_PID" 2>/dev/null || true
  [ -n "${OLLAMA_PID:-}" ] && kill "$OLLAMA_PID" 2>/dev/null || true
  [ -n "${INHIBIT_PID:-}" ] && kill "$INHIBIT_PID" 2>/dev/null || true
}
on_signal() { cleanup; exit 0; }   # exit even if we're inside the kiosk respawn loop
trap cleanup EXIT
trap on_signal INT TERM HUP

export MSN_MODEL="$MODEL" MSN_PORT="$PORT"
URL="http://localhost:${PORT}"
KIOSK="${MSN_KIOSK:-1}"
PROFILE="${TMPDIR:-/tmp}/msn-kiosk-profile"

say "starting MSN Messenger on ${URL}"
python3 server.py &
SERVER_PID=$!

# wait for the web server to be ready (catches port-in-use / startup crashes)
server_up() { curl -s -o /dev/null -m 2 "${URL}/api/health"; }
for _ in $(seq 1 20); do
  server_up && break
  kill -0 "$SERVER_PID" 2>/dev/null || die "the web server exited on startup. is port ${PORT} already in use? try a different port:  MSN_PORT=8780 bash start.sh"
  sleep 0.5
done
server_up || die "web server didn't come up on ${URL}. try a different port:  MSN_PORT=8780 bash start.sh"
ok "web server is up"

# shared browser flags (no-sandbox only needed if somehow running as root)
CHROME_FLAGS="--no-first-run --no-default-browser-check --disable-translate --disable-session-crashed-bubble --disable-infobars --autoplay-policy=no-user-gesture-required --overscroll-history-navigation=0"
[ "$(id -u 2>/dev/null || echo 1)" = "0" ] && CHROME_FLAGS="$CHROME_FLAGS --no-sandbox"
[ -n "$MSN_SCALE" ] && CHROME_FLAGS="$CHROME_FLAGS --force-device-scale-factor=$MSN_SCALE"

# Keep the screen ALWAYS ON. Three layers:
#  - block auto-suspend / idle / lid-close (systemd-inhibit on Linux, caffeinate on macOS)
#  - stop the text console blanking
# (the X-level screensaver/DPMS is disabled separately via xset, see keep_screen_on_x)
keep_awake() {
  case "$OS" in
    Darwin)
      # prevent display + system sleep for as long as this script lives
      command -v caffeinate >/dev/null 2>&1 && { caffeinate -dimsu -w "$$" >/dev/null 2>&1 & }
      ;;
    Linux)
      if command -v systemd-inhibit >/dev/null 2>&1; then
        systemd-inhibit --what=idle:sleep:handle-lid-switch \
          --who="MSN Messenger" --why="party kiosk — screen stays on" \
          --mode=block sleep infinity >/dev/null 2>&1 &
        INHIBIT_PID=$!
        ok "sleep/idle/lid-suspend blocked while running"
      else
        warn "systemd-inhibit not found — laptop may still suspend on idle/lid-close."
      fi
      # stop the text console from blanking (no-op once X is up, harmless)
      command -v setterm >/dev/null 2>&1 && setterm --blank 0 --powerdown 0 >/dev/null 2>&1 || true
      ;;
  esac
}

# Disable the X screensaver + DPMS power-saving on an active DISPLAY.
keep_screen_on_x() {
  command -v xset >/dev/null 2>&1 || return 0
  xset s off 2>/dev/null || true
  xset -dpms 2>/dev/null || true
  xset s noblank 2>/dev/null || true
}

find_browser() {
  if [ "$OS" = "Darwin" ]; then
    for b in \
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      "$HOME/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
      "/Applications/Chromium.app/Contents/MacOS/Chromium" \
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge" \
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"; do
      [ -x "$b" ] && { printf '%s' "$b"; return 0; }
    done
  else
    for b in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge brave-browser; do
      command -v "$b" >/dev/null 2>&1 && { command -v "$b"; return 0; }
    done
  fi
  return 1
}

# Everything needed to run Chromium on a BARE X console (no desktop environment):
#   - the X server itself + the wrapper that lets a console user start it
#   - an emoji font (else 🦋 and all the emoticons render as tofu boxes)
#   - base latin fonts, dbus (chromium expects it), and audio (for the MSN sounds)
# Only installs what's MISSING, so a configured appliance can boot offline without apt.
ensure_console_deps() {
  if ! command -v apt-get >/dev/null 2>&1; then
    command -v xinit >/dev/null 2>&1 || warn "no apt-get — install xorg/xinit/fonts/dbus manually for console kiosk."
    return 0
  fi
  local need=""
  command -v xinit >/dev/null 2>&1 || need="$need xserver-xorg xinit x11-xserver-utils xserver-xorg-legacy"
  # a tiny window manager so Chromium --kiosk actually fills the whole screen (no WM => half-screen)
  command -v matchbox-window-manager >/dev/null 2>&1 || need="$need matchbox-window-manager"
  command -v xdpyinfo >/dev/null 2>&1 || need="$need x11-utils"
  command -v dbus-run-session >/dev/null 2>&1 || need="$need dbus-x11"
  dpkg -s fonts-noto-color-emoji >/dev/null 2>&1 || need="$need fonts-noto-color-emoji"
  dpkg -s fonts-liberation >/dev/null 2>&1 || need="$need fonts-liberation"
  command -v pulseaudio >/dev/null 2>&1 || dpkg -s pipewire >/dev/null 2>&1 || need="$need pulseaudio"
  if [ -n "$need" ]; then
    say "installing console kiosk deps (needs sudo):$need"
    sudo apt-get update || true
    # shellcheck disable=SC2086
    sudo apt-get install -y $need || warn "some kiosk deps didn't install — kiosk may look/sound off."
  else
    ok "console kiosk deps already present"
  fi
}

# On Linux, kiosk needs a Chromium-based browser. A fresh Debian often has none,
# so install one. Debian ships a native (non-snap) `chromium` .deb that works
# perfectly with the throwaway kiosk profile.
if [ "$KIOSK" = "1" ] && [ "$OS" = "Linux" ] && ! find_browser >/dev/null 2>&1; then
  if command -v apt-get >/dev/null 2>&1; then
    say "no browser found — installing chromium for kiosk mode (needs sudo)..."
    sudo apt-get update || true
    sudo apt-get install -y chromium || sudo apt-get install -y chromium-browser || \
      warn "couldn't auto-install chromium — will fall back to the default browser."
  fi
fi

# keep the machine + screen awake for the whole party
keep_awake

# launched: "kiosk" = browser launched directly | "kiosk-x" = needs the xinit loop | "" = default browser
launched=""
if [ "$KIOSK" = "1" ] && BROWSER="$(find_browser)"; then
  if [ "$OS" = "Linux" ] && [ -z "${DISPLAY:-}" ]; then
    # bare console, no desktop session — we'll start our own X server (below)
    ensure_console_deps
    if command -v xinit >/dev/null 2>&1; then
      launched="kiosk-x"
      say "no desktop session detected — will start X + kiosk on this console"
    fi
  fi
  if [ -z "$launched" ]; then
    say "launching in kiosk fullscreen..."
    keep_screen_on_x   # we have a DISPLAY here — kill the X screensaver/DPMS
    # shellcheck disable=SC2086
    "$BROWSER" --kiosk "$URL" --user-data-dir="$PROFILE" $CHROME_FLAGS >/dev/null 2>&1 &
    BROWSER_PID=$!
    launched="kiosk"
  fi
elif [ "$KIOSK" = "1" ]; then
  warn "no Chrome/Chromium/Edge/Brave found — opening in your default browser instead."
  case "$OS" in
    Linux)  warn "(for fullscreen: 'sudo apt-get install -y chromium' then re-run, or press F11)" ;;
    *)      warn "(for true fullscreen, install Chrome or press F11 / Ctrl+Cmd+F)" ;;
  esac
fi

if [ -z "$launched" ]; then
  case "$OS" in
    Darwin) open "$URL" 2>/dev/null || true ;;
    Linux)  (xdg-open "$URL" >/dev/null 2>&1 || true) ;;
  esac
fi

ok "ready! open ${URL} in your browser if it didn't pop up."
case "$launched" in
  kiosk)   [ "$OS" = "Darwin" ] && say "to EXIT kiosk: press Cmd+Q (or Cmd+W)." || say "to EXIT kiosk: press Ctrl+W (or Alt+F4)." ;;
  kiosk-x) say "kiosk is running on this console. press Ctrl+C here to stop everything." ;;
esac
say "tip: run with MSN_KIOSK=0 bash start.sh to open in a normal browser window."
echo
say "press Ctrl+C here to shut everything down. have fun at the party! :)"

if [ "$launched" = "kiosk-x" ]; then
  # appliance mode: own the console with X + the browser, and respawn if it exits.
  # Write the X session to a file (avoids quoting hell): disable screen blanking,
  # start audio, then run the browser as the sole X client via dbus.
  vt="vt$(fgconsole 2>/dev/null || echo 1)"
  XSESS="${TMPDIR:-/tmp}/msn-kiosk-session.sh"
  {
    echo '#!/bin/sh'
    echo 'command -v xset >/dev/null 2>&1 && xset s off -dpms s noblank'
    # make sure X is at the panel's native (or forced) resolution
    if [ -n "$MSN_RES" ]; then
      printf 'command -v xrandr >/dev/null 2>&1 && xrandr -s "%s" 2>/dev/null || true\n' "$MSN_RES"
    else
      echo 'command -v xrandr >/dev/null 2>&1 && xrandr --auto >/dev/null 2>&1 || true'
    fi
    echo 'command -v pulseaudio >/dev/null 2>&1 && pulseaudio --start >/dev/null 2>&1'
    # a window manager so --kiosk fills the screen; without one Chromium opens half-width
    echo 'command -v matchbox-window-manager >/dev/null 2>&1 && matchbox-window-manager -use_titlebar no >/dev/null 2>&1 &'
    # detect the real screen size and size the window to it (belt-and-suspenders for no-WM)
    printf 'SCALE=%s\n' "${MSN_SCALE:-1}"
    echo 'RES=$(xdpyinfo 2>/dev/null | awk "/dimensions:/{print \$2; exit}")'
    echo 'W=${RES%x*}; H=${RES#*x}'
    echo '[ -z "$W" ] && W=1920; [ -z "$H" ] && H=1080'
    # --window-size is in LOGICAL (DIP) px; divide by the scale or the window
    # overshoots the screen and the UI gets clipped / looks tiny
    echo 'LW=$(awk "BEGIN{printf \"%d\", $W/$SCALE}" 2>/dev/null); [ -z "$LW" ] && LW=$W'
    echo 'LH=$(awk "BEGIN{printf \"%d\", $H/$SCALE}" 2>/dev/null); [ -z "$LH" ] && LH=$H'
    echo 'sleep 0.5'   # give the WM a moment to come up
    if command -v dbus-run-session >/dev/null 2>&1; then
      printf 'exec dbus-run-session -- "%s" --kiosk --window-position=0,0 --window-size=$LW,$LH --user-data-dir="%s" %s "%s"\n' "$BROWSER" "$PROFILE" "$CHROME_FLAGS" "$URL"
    else
      printf 'exec "%s" --kiosk --window-position=0,0 --window-size=$LW,$LH --user-data-dir="%s" %s "%s"\n' "$BROWSER" "$PROFILE" "$CHROME_FLAGS" "$URL"
    fi
  } > "$XSESS"
  chmod +x "$XSESS"
  while kill -0 "$SERVER_PID" 2>/dev/null; do
    xinit "$XSESS" -- :0 "$vt" >/tmp/msn-xinit.log 2>&1 || true
    kill -0 "$SERVER_PID" 2>/dev/null || break
    warn "kiosk exited — restarting in 2s (Ctrl+C to quit)..."
    sleep 2
  done
else
  wait "$SERVER_PID"
fi
