"use strict";

/* ------------------------------------------------------------------ *
 *  MSN Messenger simulator — front-end
 * ------------------------------------------------------------------ */

let DATA = { you: {}, contacts: [] };
const chats = {};          // id -> { el, log, history, contact, open }
let zTop = 100;
let activeChatId = null;    // the chat the user is currently looking at

// kickoff prompts (sent to the model but never shown / stored as your messages)
const GREETING = "(im ur mate n iv just opened a chat window wiv u out of nowhere. say hey n kick off the convo in character — drop what ur up to or a scrap of gossip, n leave me sumthing to reply to. keep it to 1 short line, dry n low-key, dont gush)";
const POKE = "(u started this convo earlier n its gone a bit quiet. send a fresh msg to poke them back into it in character — maybe ur bored, ur mum's finally off the phone, or u just remembered sum gossip. keep it short n give them sumthing to reply to)";

function setActive(id) {
  activeChatId = id;
  flashTask(id, false);
}

/* ---------- avatar generation (cheap, deterministic, retro) ---------- */
function avatarSvg(seed, color) {
  // little MSN-style "buddy" silhouette on a colored tile
  const c = color || "#7ec0ee";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">` +
    `<rect width="40" height="40" fill="${c}"/>` +
    `<rect width="40" height="40" fill="url(#g)" opacity=".35"/>` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0" stop-color="#fff" stop-opacity=".6"/>` +
    `<stop offset="1" stop-color="#000" stop-opacity=".25"/></linearGradient></defs>` +
    `<circle cx="20" cy="15" r="7" fill="#fff" opacity=".92"/>` +
    `<path d="M7 38 C7 27 14 24 20 24 C26 24 33 27 33 38 Z" fill="#fff" opacity=".92"/>` +
    `</svg>`;
  return "url('data:image/svg+xml;utf8," + encodeURIComponent(svg) + "')";
}

/* ---------- emoticon mapping (text -> emoji) ---------- */
const EMO = [
  [":)", "🙂"], [":-)", "🙂"], ["=)", "😊"], [":D", "😀"], [":-D", "😀"],
  ["xD", "😆"], ["XD", "😆"], [":P", "😛"], [":-P", "😛"], [";)", "😉"], [";-)", "😉"],
  [":(", "🙁"], [":-(", "🙁"], [":'(", "😢"], [":o", "😮"], [":O", "😮"], [":S", "😖"],
  ["<3", "❤️"], ["</3", "💔"], ["(Y)", "👍"], ["(N)", "👎"], ["(L)", "❤️"], ["(K)", "💋"],
  ["(H)", "😎"], ["B)", "😎"], [":@", "😠"], [":|", "😐"], ["(6)", "😈"], ["(A)", "😇"],
  [":*", "😘"], ["(coffee)", "☕"], ["(music)", "🎵"], ["(cake)", "🎂"], ["(star)", "⭐"],
  ["(rofl)", "🤣"], ["(party)", "🎉"]
];
const EMO_PICKER = [
  ":)", ":D", ":P", ";)", ":(", ":'(", "xD", ":O", ":S", "(H)",
  "<3", "</3", "(Y)", "(N)", "(L)", "(K)", "(6)", "(A)", "(cake)", "(party)",
  "(music)", "(coffee)", "(star)", "(rofl)"
];
function emotify(text) {
  // escape html first
  let t = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // re-allow our </3 etc by working on escaped string with escaped tokens
  for (const [k, v] of EMO) {
    const ek = k.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    t = t.split(ek).join(`<span class="emoji">${v}</span>`);
  }
  return t;
}

/* ---------- retro 2000s sounds via Web Audio ---------- */
let AC = null;
function actx() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  return AC;
}
function beep(freqs, dur, type, vol) {
  const ac = actx(); if (!ac) return;
  const t0 = ac.currentTime;
  freqs.forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type || "sine"; o.frequency.value = f;
    const start = t0 + i * dur;
    g.gain.setValueAtTime(0, start);
    g.gain.linearRampToValueAtTime(vol || 0.18, start + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    o.connect(g); g.connect(ac.destination);
    o.start(start); o.stop(start + dur);
  });
}
const snd = {
  msgIn:  () => beep([660, 880], 0.12, "sine", 0.2),       // classic ding-ding
  msgOut: () => beep([880], 0.08, "sine", 0.12),
  signin: () => beep([523, 659, 784, 1047], 0.1, "triangle", 0.16), // door open
  nudge:  () => beep([140, 90], 0.18, "square", 0.25),
  win:    () => beep([523, 659, 784, 1047, 1319, 1568], 0.11, "triangle", 0.18)
};
// let other scripts (solitaire) trigger sounds
window.__msnSound = (n) => { if (snd[n]) snd[n](); };

/* ---------- drag ---------- */
function makeDraggable(win, handle) {
  let sx, sy, ox, oy, drag = false;
  handle.addEventListener("mousedown", (e) => {
    if (e.target.closest("button, select")) return;
    drag = true; sx = e.clientX; sy = e.clientY;
    const r = win.getBoundingClientRect();
    ox = r.left; oy = r.top; win.style.zIndex = ++zTop;
    e.preventDefault();
  });
  window.addEventListener("mousemove", (e) => {
    if (!drag) return;
    let nx = ox + e.clientX - sx, ny = oy + e.clientY - sy;
    nx = Math.max(0, Math.min(nx, window.innerWidth - 80));
    ny = Math.max(0, Math.min(ny, window.innerHeight - 60));
    win.style.left = nx + "px"; win.style.top = ny + "px";
  });
  window.addEventListener("mouseup", () => { drag = false; });
}

/* ---------- main window setup ---------- */
async function init() {
  const res = await fetch("/api/personas");
  DATA = await res.json();

  const me = DATA.you;
  document.getElementById("me-name").textContent = me.name;
  document.getElementById("me-psm").textContent = me.psm;
  document.getElementById("me-avatar").style.backgroundImage = avatarSvg("me", me.color);

  buildContactList();

  const main = document.getElementById("main-window");
  makeDraggable(main, main.querySelector(".titlebar"));
  main.querySelector(".tb-close").onclick = () => main.style.display = "none";
  main.addEventListener("mousedown", () => main.style.zIndex = ++zTop);

  startClock();
  // sign-in sound on first user interaction (autoplay policies)
  window.addEventListener("pointerdown", () => { actx(); }, { once: true });
  setTimeout(() => snd.signin(), 400);

  setupStartMenu();

  // #demo in the URL auto-opens a chat (handy for previews/screenshots)
  if (location.hash === "#demo" && DATA.contacts[0]) {
    setTimeout(() => openChat(DATA.contacts[0]), 700);
  }

  // buddies message you first on a ~10 min jittered timer (first one comes sooner)
  scheduleAutoMessage(true);

  // #auto triggers an unprompted buddy message immediately (debug/preview)
  if (location.hash === "#auto") setTimeout(autoMessageTick, 900);
  // #sol / #startmenu for previews
  if (location.hash === "#sol") setTimeout(() => window.openSolitaire && window.openSolitaire(), 700);
  if (location.hash === "#startmenu") setTimeout(() => document.getElementById("start-btn").click(), 700);
  if (location.hash === "#lime") setTimeout(() => {
    if (!window.openLimeWire) return;
    window.openLimeWire();
    const i = document.querySelector(".lw-searchbar input");
    if (i) { i.value = "eminem"; document.querySelector(".lw-search-btn").click(); }
  }, 700);
  if (location.hash === "#dlg") setTimeout(() => msnDialog({
    title: "Internet Explorer", titleIcon: "🌐", icon: "🌐",
    html: "Connecting to the internet at 56k...<br><br><tt>[████░░░░░░░░]</tt><br><br>est. time remaining: 2 hours<br><i>pls dont pick up the phone</i>"
  }), 700);
}

/* ---------- in-browser XP dialog (replaces native alert) ---------- */
let dlgZ = 9000;
function msnDialog(opts = {}) {
  return new Promise((resolve) => {
    const el = document.createElement("div");
    el.className = "window msn-dialog";
    el.style.zIndex = ++dlgZ;
    const buttons = (opts.buttons && opts.buttons.length) ? opts.buttons : [{ label: "OK", value: "ok", primary: true }];
    el.innerHTML =
      `<div class="titlebar"><span class="tb-icon">${opts.titleIcon || "🦋"}</span>` +
      `<span class="tb-title">${escapeHtml(opts.title || "MSN Messenger")}</span>` +
      `<span class="tb-buttons"><button class="tb-btn tb-close" data-x>✕</button></span></div>` +
      `<div class="dlg-body">${opts.icon ? `<span class="dlg-icon">${opts.icon}</span>` : ""}` +
      `<div class="dlg-text">${opts.html != null ? opts.html : escapeHtml(opts.text || "")}</div></div>` +
      `<div class="dlg-buttons"></div>`;
    const close = (val) => { el.remove(); resolve(val); };
    const bwrap = el.querySelector(".dlg-buttons");
    buttons.forEach((b) => {
      const btn = document.createElement("button");
      btn.className = "dlg-btn" + (b.primary ? " primary" : "");
      btn.textContent = b.label;
      btn.onclick = () => close(b.value != null ? b.value : b.label);
      bwrap.appendChild(btn);
    });
    el.querySelector("[data-x]").onclick = () => close(null);
    document.getElementById("desktop").appendChild(el);
    const w = opts.width || 340;
    el.style.width = w + "px";
    el.style.left = Math.max(10, (window.innerWidth - w) / 2) + "px";
    el.style.top = Math.max(10, (window.innerHeight - 180) / 2.4) + "px";
    if (typeof makeDraggable === "function") makeDraggable(el, el.querySelector(".titlebar"));
    el.addEventListener("mousedown", () => { el.style.zIndex = ++dlgZ; });
    snd.msgIn();
  });
}
window.msnDialog = msnDialog;

/* ---------- start menu ---------- */
function setupStartMenu() {
  const btn = document.getElementById("start-btn");
  const menu = document.getElementById("start-menu");
  const toggle = (show) => {
    const open = show != null ? show : menu.hasAttribute("hidden");
    if (open) menu.removeAttribute("hidden"); else menu.setAttribute("hidden", "");
    btn.classList.toggle("active", open);
  };
  btn.onclick = (e) => { e.stopPropagation(); toggle(); };
  document.addEventListener("click", (e) => {
    if (!menu.contains(e.target) && e.target !== btn) toggle(false);
  });

  const showMain = () => {
    const m = document.getElementById("main-window");
    m.style.display = "flex"; m.style.zIndex = ++zTop;
  };
  menu.querySelectorAll(".sm-item, .sm-foot").forEach((item) => {
    item.onclick = () => {
      toggle(false);
      switch (item.dataset.a) {
        case "msn": showMain(); break;
        case "solitaire": if (window.openSolitaire) window.openSolitaire(); break;
        case "limewire": if (window.openLimeWire) window.openLimeWire(); break;
        case "ie": msnDialog({
            title: "Internet Explorer", titleIcon: "🌐", icon: "🌐",
            html: "Connecting to the internet at 56k...<br><br><tt>[████░░░░░░░░]</tt><br><br>est. time remaining: 2 hours<br><i>pls dont pick up the phone</i>"
          }); break;
        case "logoff": case "shutdown": msnDialog({
            title: "Turn Off Computer", titleIcon: "⏻", icon: "💾",
            html: "It is now safe to turn off your computer.<br><br>...jk!! the party's not over yet 🎂"
          }); break;
      }
    };
  });
}

/* ---------- buddies messaging you first ---------- */
function visibleChats() {
  return Object.values(chats).filter(c => c.open && c.el.style.display !== "none");
}
function autoMessageTick() {
  scheduleAutoMessage();                          // always queue the next one
  if (visibleChats().length >= 2) return;         // max 2 windows on screen — never spam
  const showing = new Set(visibleChats().map(c => c.contact.id));
  const pool = DATA.contacts.filter(c => !showing.has(c.id));
  if (!pool.length) return;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  openChat(pick, { auto: true });
}
function scheduleAutoMessage(seed) {
  // seed: first message ~3-6 min in; after that ~9-12 min apart
  const mins = seed ? (3 + Math.random() * 3) : (9 + Math.random() * 3);
  setTimeout(autoMessageTick, mins * 60 * 1000);
}

function buildContactList() {
  const list = document.getElementById("contact-list");
  list.innerHTML = "";
  const online = DATA.contacts.filter(c => c.status !== "offline");
  const offline = DATA.contacts.filter(c => c.status === "offline");

  addGroup(list, `Online (${online.length})`, online);
  if (offline.length) addGroup(list, `Not Online (${offline.length})`, offline);
}

function addGroup(list, title, contacts) {
  const h = document.createElement("div");
  h.className = "group-header"; h.textContent = title;
  list.appendChild(h);
  for (const c of contacts) {
    const row = document.createElement("div");
    row.className = "contact " + (c.status === "offline" ? "offline" : "");
    const dot = { online: "online", busy: "busy", away: "away", offline: "offline" }[c.status] || "online";
    row.innerHTML =
      `<span class="contact-icon" style="background-image:${avatarSvg(c.id, c.color)};background-size:cover"></span>` +
      `<span class="contact-name">${escapeHtml(c.name)}</span>` +
      `<span class="status-dot ${dot}"></span>`;
    row.title = c.psm;
    row.ondblclick = () => openChat(c);
    row.onclick = (e) => { if (e.detail === 1) setTimeout(() => {}, 0); };
    // single click also opens (party-friendly), double-click guard handled by open check
    row.addEventListener("click", () => openChat(c));
    list.appendChild(row);
  }
}

/* ---------- chat windows ---------- */
function openChat(contact, opts = {}) {
  const auto = !!opts.auto;   // buddy messaging you first — don't steal focus
  let chat = chats[contact.id];
  if (chat) {
    chat.el.style.display = "flex";
    chat.open = true;
    if (auto) {
      // re-poke an existing convo in the background
      setTimeout(() => botReply(chat, POKE), 500 + Math.random() * 700);
    } else {
      chat.el.style.zIndex = ++zTop;
      setActive(contact.id);
      chat.input.focus();
    }
    return;
  }

  const tpl = document.getElementById("chat-template");
  const el = tpl.content.firstElementChild.cloneNode(true);
  document.getElementById("desktop").appendChild(el);

  // cascade position
  const n = Object.keys(chats).length;
  el.style.left = (400 + n * 28) % Math.max(120, window.innerWidth - 600) + "px";
  el.style.top = (54 + n * 28) % Math.max(120, window.innerHeight - 540) + "px";
  if (!auto) el.style.zIndex = ++zTop;   // auto windows open behind, announced by toast

  const email = contact.id + "@hotmail.com";
  el.querySelector(".chat-titlebar .tb-title").textContent = contact.name + " - Conversation";
  el.querySelector(".to-name").textContent = contact.name;
  el.querySelector(".to-email").textContent = "<" + email + ">";
  el.querySelector(".big-avatar").style.backgroundImage = avatarSvg(contact.id, contact.color);
  el.querySelector(".big-avatar2").style.backgroundImage = avatarSvg("me", DATA.you.color);

  const log = el.querySelector(".chat-log");
  const input = el.querySelector(".chat-input");
  const typingBar = el.querySelector(".typing-bar");

  chat = chats[contact.id] = { el, log, input, typingBar, contact, history: [], open: true, busy: false };

  // system line
  sysLine(chat, `${contact.name} <${email}> has been added to the conversation`);
  sysLine(chat, `Never give out your password or credit card number in an instant message conversation.`);

  // wire up
  makeDraggable(el, el.querySelector(".titlebar"));
  el.addEventListener("mousedown", () => { el.style.zIndex = ++zTop; setActive(contact.id); });
  el.querySelector('[data-act="close"]').onclick = () => { el.style.display = "none"; chat.open = false; };
  el.querySelector('[data-act="min"]').onclick = () => { el.style.display = "none"; chat.open = false; };

  el.querySelector(".send-btn").onclick = () => sendMsg(chat);
  input.addEventListener("focus", () => setActive(contact.id));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(chat); }
  });

  el.querySelector(".nudge-btn").onclick = () => sendNudge(chat, true);
  el.querySelector(".wink-btn").onclick = () => { addMsg(chat, "me", DATA.you.name, "(wink) *blows a kiss*"); pushHist(chat, "user", "*sends a wink*"); botReply(chat); };

  // emoticon tray
  const tray = el.querySelector(".emoticon-tray");
  for (const e of EMO_PICKER) {
    const b = document.createElement("button");
    b.innerHTML = emotify(e); b.title = e;
    b.onclick = () => { input.value += (input.value && !input.value.endsWith(" ") ? " " : "") + e + " "; input.focus(); };
    tray.appendChild(b);
  }
  el.querySelector(".emoticon-btn").onclick = () => { tray.hidden = !tray.hidden; };

  addTaskItem(contact);
  if (!auto) { setActive(contact.id); input.focus(); }

  // opening greeting from the bot after a beat
  setTimeout(() => botReply(chat, GREETING), 600 + Math.random() * 600);
}

function sysLine(chat, text) {
  const d = document.createElement("div");
  d.className = "msg system"; d.textContent = text;
  chat.log.appendChild(d); chat.log.scrollTop = chat.log.scrollHeight;
}

function addMsg(chat, who, name, text) {
  const d = document.createElement("div");
  d.className = "msg " + who;
  d.innerHTML = `<span class="who">${escapeHtml(name)} says:</span> <span class="body">${emotify(text)}</span>`;
  chat.log.appendChild(d); chat.log.scrollTop = chat.log.scrollHeight;
}

function pushHist(chat, role, content) { chat.history.push({ role, content }); }

function sendMsg(chat) {
  const text = chat.input.value.trim();
  if (!text || chat.busy) return;
  chat.input.value = "";
  addMsg(chat, "me", DATA.you.name, text);
  pushHist(chat, "user", text);
  snd.msgOut();
  botReply(chat);
}

function sendNudge(chat, fromMe) {
  snd.nudge();
  chat.el.classList.remove("nudging"); void chat.el.offsetWidth;
  chat.el.classList.add("nudging");
  sysLine(chat, fromMe ? `You have just sent a Nudge!` : `${chat.contact.name} just sent you a Nudge!`);
  if (fromMe) { pushHist(chat, "user", "*NUDGE* (shakes the screen)"); botReply(chat); }
}

async function botReply(chat, kickoff) {
  if (chat.busy) return;
  chat.busy = true;
  const name = chat.contact.name;

  // "is typing" indicator
  chat.typingBar.textContent = `${name} is writing a message...`;

  // kickoff (greeting / re-poke) is an instruction to the model, not a shown message
  const messages = kickoff
    ? chat.history.concat([{ role: "user", content: kickoff }])
    : chat.history;

  let reply = "";
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ persona_id: chat.contact.id, messages })
    });
    const j = await res.json();
    reply = (j.reply || "").trim();
  } catch (e) {
    reply = "ugh my net just died lol brb";
  }

  // simulate typing time based on length (feels real, never instant)
  const thinkMs = Math.min(2600, 500 + reply.length * 22);
  await new Promise(r => setTimeout(r, thinkMs));
  chat.typingBar.textContent = "";

  if (!reply) reply = "lol";
  addMsg(chat, "them", name, reply);
  pushHist(chat, "assistant", reply);
  chat.busy = false;

  // ding always; if you're not looking at this chat, flash the taskbar + pop a toast
  snd.msgIn();
  const looking = activeChatId === chat.contact.id && chat.open && document.hasFocus();
  if (!looking) {
    flashTask(chat.contact.id, true);
    showToast(chat.contact, reply);
  }
}

/* ---------- taskbar items ---------- */
function addTaskItem(contact) {
  const items = document.getElementById("task-items");
  const t = document.createElement("div");
  t.className = "task-item"; t.dataset.id = contact.id;
  t.innerHTML = `<span class="tb-icon">🦋</span><span class="ti-label">${escapeHtml(contact.name)}</span>`;
  t.onclick = () => openChat(contact);
  items.appendChild(t);
}
function flashTask(id, on) {
  const t = document.querySelector(`.task-item[data-id="${id}"]`);
  if (t) t.classList.toggle("flash", !!on);
}

/* ---------- incoming toast ---------- */
function showToast(contact, text) {
  const old = document.querySelector(".msn-toast"); if (old) old.remove();
  const t = document.createElement("div");
  t.className = "msn-toast";
  t.innerHTML = `<div class="t-title">🦋 ${escapeHtml(contact.name)}</div>` +
                `<div class="t-body">${emotify(text.slice(0, 90))}</div>`;
  t.onclick = () => { openChat(contact); t.remove(); };
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 6000);
}

/* ---------- clock ---------- */
function startClock() {
  const el = document.getElementById("clock");
  const tick = () => {
    const d = new Date();
    let h = d.getHours(), m = d.getMinutes();
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    el.textContent = `${h}:${String(m).padStart(2, "0")} ${ap}`;
  };
  tick(); setInterval(tick, 1000);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

init();
