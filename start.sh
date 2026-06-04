#!/usr/bin/env bash
# =====================================================================
#  MSN Messenger Simulator  —  one-command launcher (macOS + Debian/Ubuntu)
#  Usage:   bash start.sh
#  Config:  MSN_MODEL=qwen2.5:3b  MSN_PORT=8765  bash start.sh
# =====================================================================
set -euo pipefail

cd "$(dirname "$0")"

MODEL="${MSN_MODEL:-llama3.1:8b}"
PORT="${MSN_PORT:-8765}"
OLLAMA_API="http://127.0.0.1:11434"

c_blue=$'\033[1;36m'; c_grn=$'\033[1;32m'; c_yel=$'\033[1;33m'; c_red=$'\033[1;31m'; c_off=$'\033[0m'
say()  { printf "%s\n" "${c_blue}::${c_off} $*"; }
ok()   { printf "%s\n" "${c_grn}ok${c_off} $*"; }
warn() { printf "%s\n" "${c_yel}!!${c_off} $*"; }
die()  { printf "%s\n" "${c_red}xx${c_off} $*" >&2; exit 1; }

OS="$(uname -s)"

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
}
trap cleanup EXIT INT TERM HUP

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

# Find a Chromium-based browser for true kiosk fullscreen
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

launched=""
if [ "$KIOSK" = "1" ]; then
  if BROWSER="$(find_browser)"; then
    say "launching in kiosk fullscreen..."
    # clean throwaway profile; autoplay on so the MSN sounds work without a click
    "$BROWSER" \
      --kiosk "$URL" \
      --user-data-dir="$PROFILE" \
      --no-first-run --no-default-browser-check --disable-translate \
      --disable-session-crashed-bubble --disable-infobars \
      --autoplay-policy=no-user-gesture-required \
      --overscroll-history-navigation=0 \
      >/dev/null 2>&1 &
    BROWSER_PID=$!
    launched="kiosk"
  else
    warn "no Chrome/Chromium/Edge/Brave found — opening in your default browser instead."
    case "$OS" in
      Linux)  warn "(for fullscreen: 'sudo apt-get install -y chromium' then re-run, or press F11)" ;;
      *)      warn "(for true fullscreen, install Chrome or press F11 / Ctrl+Cmd+F)" ;;
    esac
  fi
fi

if [ -z "$launched" ]; then
  case "$OS" in
    Darwin) open "$URL" 2>/dev/null || true ;;
    Linux)  (xdg-open "$URL" >/dev/null 2>&1 || true) ;;
  esac
fi

ok "ready! open ${URL} in your browser if it didn't pop up."
if [ "$launched" = "kiosk" ]; then
  case "$OS" in
    Darwin) say "to EXIT kiosk: press Cmd+Q (or Cmd+W)." ;;
    Linux)  say "to EXIT kiosk: press Ctrl+W (or Alt+F4)." ;;
  esac
fi
say "tip: run with MSN_KIOSK=0 bash start.sh to open in a normal browser window."
echo
say "press Ctrl+C here to shut everything down. have fun at the party! :)"
wait "$SERVER_PID"
