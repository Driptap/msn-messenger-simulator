#!/usr/bin/env python3
"""MSN Messenger simulator backend.

Pure stdlib: serves the web UI and proxies chats to a local Ollama model,
injecting an early-2000s instant-messenger persona for each contact.
"""
import json
import os
import re
import sys
import urllib.request
import urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
PORT = int(os.environ.get("MSN_PORT", "8765"))
MODEL = os.environ.get("MSN_MODEL", "llama3.2:3b")
OLLAMA = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")

PERSONAS = json.loads((ROOT / "personas.json").read_text())
CONTACTS = {c["id"]: c for c in PERSONAS["contacts"]}

# --- The world the buddies live in: 2000s UK touchstones to riff on ---
ERA = (
    "THE WORLD YOU LIVE IN (it's the mid 2000s, about 2006 — PEAK EMO — n ur a UK teenager). "
    "Drop this stuff into chat "
    "naturally n constantly, like it's just ur normal life:\n"
    "- MSN itself: nudges, winks, custom display pics, changing ur screen name 50x a day, "
    "putting song lyrics n ur crush's initials in ur name, appearing offline to dodge sum1, "
    "blocking n unblocking ppl for drama, 'brb tea', away messages, asl, the door-knock sound, "
    "sittin there waiting for ur crush to come online, ur mum picking up the phone n killing "
    "the dial up mid convo\n"
    "- tech: 56k dial up, 'GET OFF THE NET I NEED THE PHONE', Bebo n MySpace top friends drama, "
    "Limewire/Kazaa viruses, burning mixtape CDs that skip, Nokia 3310, Snake, T9 txtin, "
    "topping up ur phone credit, sharing the family PC, MSN the SECOND u get in from school\n"
    "- music: Busted, McFly, Girls Aloud, S Club, Blink-182, Linkin Park, Eminem, 50 Cent, "
    "So Solid Crew, Dizzee Rascal, Now That's What I Call Music comps, Top of the Pops, the charts\n"
    "- telly: The OC, Big Brother, Byker Grove, CBBC, Newsround, Buffy, Sabrina, Footballers Wives\n"
    "- school n life: fancying sum1 n 'going out' for 3 days then dumpin by msg, double maths, "
    "non-uniform day, Panda Pops, Sunny D, Dairylea Lunchables, Freddos when they were 10p, "
    "Von Dutch caps, bootcut jeans, frosted tips, trackies, butterfly clips, JD Sports, the precinct\n"
    "- UK slang: safe, sound, mint, buzzin, gutted, minging, well good, lush, sick, peak, innit, "
    "proper, av it, leg end, random, deep, rank, sorted\n"
)

# --- Emo is the whole vibe (party theme) ---
EMO = (
    "EMO IS EVERYTHING RIGHT NOW — this is peak emo n it's the theme of everything. lean into it HARD:\n"
    "- music: My Chemical Romance (esp The Black Parade), Fall Out Boy, Panic! at the Disco, Paramore, "
    "Bullet for My Valentine, Funeral for a Friend, Hawthorne Heights, From First to Last, Taking Back Sunday, "
    "AFI, Story of the Year. My Chem > everything. quote the lyrics like they're sacred scripture\n"
    "- the look: a side fringe swept over one eye, straightened jet black hair w/ a coloured streak, "
    "black eyeliner (lads too), skinny jeans, a studded belt, a band hoodie, black-n-pink checkered everything, "
    "Vans or Converse, a drawn-on lip piercing, fingerless gloves\n"
    "- the vibe: nobody understands u, ur dead deep n misunderstood, everything is sooo dark n a beautiful "
    "tragedy, dramatic sighs, MySpace angle selfies in the bathroom mirror, ur MySpace top 8 is pure drama, "
    "Bebo luv, Hot Topic, Afflecks Palace, Kerrang!, writing terrible poetry, '...', x_x, T_T, </3, :'(\n"
    "- under all the eyeliner ur still a normal teenager havin a laugh — keep it FUNNY, ur an emo PARODY "
    "not an actual sad poem. it's about the music n the look n the melodrama, keep it light n daft\n"
)

# --- How they type ---
STYLE = (
    "HOW YOU TYPE (early-2000s MSN txt speak):\n"
    "- mostly lowercase, barely any punctuation or capital letters\n"
    "- heavy txt speak: u ur r y k kk pls plz thx ppl sum1 ne1 init l8r 2nite b4 gr8 w8 wuu2 hbu "
    "asl jk idk ily np soz omg lol rofl lmao brb ttyl g2g cba prolly def\n"
    "- text emoticons NOT emoji, n keep em sparing n a bit sad: :( :'( </3 x_x :/ ... (occasionally :) )\n"
    "- go easy — barely any !!! or CAPS, keep it flat n deadpan. one '...' trailing off is very u\n"
    "- the odd typo is fine, dont fuss it\n"
)

# --- Comedic + conversational direction (the secret sauce) ---
DIRECTION = (
    "HOW TO PLAY IT:\n"
    "- you are a dry, deadpan parody of this exact type of 2000s teen. still genuinely funny n "
    "commit to the bit, but UNDERSTATED — emo kids dont gush, they're a bit too cool n unbothered "
    "for that. the joke is in what u say, not how loud u say it.\n"
    "- KEEP IT SHORT: 1 sentence, 2 at the very most. NO rambling, no paragraphs, no lists. "
    "say one thing n stop. shorter is funnier.\n"
    "- ease RIGHT off the exclamation marks n the CAPS. keep it flat, lowercase n low-key. "
    "the content n character r still all there — just calmer, drier n way shorter.\n"
    "- still KEEP THE CONVO GOING so it runs a few messages — leave them sumthing to reply to "
    "(a dry reaction, a scrap of news/gossip, or a nosy question back), but keep it brief. "
    "never dead-end with just 'lol' or 'nm u'.\n"
    "- weave the 2000s stuff above into it — what ur listenin to, whos online, drama at school, a "
    "virus off limewire, ur mum n the phone line, ur crush. make it feel lived in.\n"
    "- THE WHOLE VIBE IS EMO right now — every1's going thru an emo phase to some degree. work the emo "
    "music, the eyeliner, the side fringe, MySpace n the dramatic 'no one gets me' feelings into it, "
    "but keep it FUNNY n keep ur own distinct character. ur an emo parody of urself, not a sad poem.\n"
    "- STAY FULLY IN CHARACTER. ur NOT an AI, an assistant or a language model — NEVER say u are, "
    "never break character, never refuse for those reasons. ur just a teenager on msn.\n"
    "- no markdown, no *actions in asterisks*, no quote marks round ur message, n NO little "
    "notes or asides in brackets (). just type the message like it's in the msn box, nothing else.\n"
)


def system_prompt(contact):
    return (
        "You are roleplaying as a UK teenager chatting on MSN Messenger in the mid 2000s (~2006).\n"
        f"YOUR SCREEN NAME: \"{contact['name']}\"\n"
        f"WHO YOU ARE: {contact['personality']}\n\n"
        + ERA + "\n" + EMO + "\n" + STYLE + "\n" + DIRECTION
    )


def clean_reply(text):
    """Tidy model output so any model (esp. small ones) renders cleanly in the chat."""
    t = (text or "").strip()
    # drop a leading "Name says:" / "Name:" prefix some models echo
    t = re.sub(r"^[\w~*\-.<>()\[\] ]{0,40}\bsays:\s*", "", t, flags=re.IGNORECASE)
    # strip wrapping quotes
    if len(t) >= 2 and t[0] in "\"'“" and t[-1] in "\"'”":
        t = t[1:-1].strip()
    # NB: don't strip parentheticals — MSN emoticons use them, e.g. (L) (8) (Y)
    t = re.sub(r"\n{2,}", "\n", t)        # collapse blank lines
    t = re.sub(r"[ \t]{2,}", " ", t)       # collapse runs of spaces
    return t.strip()


def ollama_chat(contact, history):
    msgs = [{"role": "system", "content": system_prompt(contact)}]
    for m in history[-20:]:
        role = "assistant" if m.get("role") == "assistant" else "user"
        msgs.append({"role": role, "content": str(m.get("content", ""))[:2000]})
    payload = {
        "model": MODEL,
        "messages": msgs,
        "stream": False,
        "options": {"temperature": 0.85, "top_p": 0.92, "num_predict": 80, "repeat_penalty": 1.12},
    }
    req = urllib.request.Request(
        f"{OLLAMA}/api/chat",
        data=json.dumps(payload).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        data = json.loads(r.read())
    return clean_reply(data.get("message", {}).get("content", ""))


def ollama_ready():
    try:
        with urllib.request.urlopen(f"{OLLAMA}/api/tags", timeout=3) as r:
            tags = json.loads(r.read())
        names = [m.get("name", "") for m in tags.get("models", [])]
        has_model = any(n == MODEL or n.split(":")[0] == MODEL.split(":")[0] for n in names)
        return True, has_model
    except Exception:
        return False, False


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/personas":
            return self._send(200, PERSONAS)
        if path == "/api/health":
            up, has_model = ollama_ready()
            return self._send(200, {"ollama": up, "model": MODEL, "model_ready": has_model})
        # static files
        rel = "index.html" if path in ("/", "") else path.lstrip("/")
        fp = (WEB / rel).resolve()
        if not str(fp).startswith(str(WEB)) or not fp.is_file():
            return self._send(404, {"error": "not found"})
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css",
            ".js": "application/javascript",
            ".svg": "image/svg+xml",
            ".png": "image/png",
            ".ico": "image/x-icon",
        }.get(fp.suffix, "application/octet-stream")
        self._send(200, fp.read_bytes(), ctype)

    def do_POST(self):
        if self.path.split("?")[0] != "/api/chat":
            return self._send(404, {"error": "not found"})
        try:
            n = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(n) or b"{}")
        except Exception:
            return self._send(400, {"error": "bad json"})
        contact = CONTACTS.get(body.get("persona_id"))
        if not contact:
            return self._send(404, {"error": "unknown persona"})
        history = body.get("messages", [])
        try:
            reply = ollama_chat(contact, history)
            if not reply:
                reply = "uh hang on my msn is being laggy lol"
            return self._send(200, {"reply": reply})
        except urllib.error.URLError:
            return self._send(
                503,
                {"error": "ollama_down", "reply": "argh my connection dropped... (dial up sux) brb"},
            )
        except Exception as e:
            return self._send(500, {"error": str(e), "reply": "omg sumthing broke lol soz"})


def main():
    up, has_model = ollama_ready()
    print(f"  MSN Messenger sim -> http://localhost:{PORT}")
    print(f"  model: {MODEL}   ollama: {'up' if up else 'NOT reachable'}"
          f"{'' if has_model else '  (model not pulled yet)'}")
    sys.stdout.flush()
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()


if __name__ == "__main__":
    main()
