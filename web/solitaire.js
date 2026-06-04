"use strict";
/* ============================================================
 *  Klondike Solitaire — self-contained, no dependencies.
 *  Styled like Windows XP Solitaire. Exposes window.openSolitaire().
 * ============================================================ */
(function () {
  const SUITS = ["♠", "♥", "♦", "♣"]; // spades hearts diamonds clubs
  const RANKS = [null, "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const isRed = (s) => s === 1 || s === 2;

  let win = null;     // the window element
  let board = null;   // the board element
  let status = null;
  let game = null;    // state
  let drag = null;    // active drag

  function newGame() {
    const deck = [];
    for (let s = 0; s < 4; s++) for (let r = 1; r <= 13; r++) deck.push({ rank: r, suit: s, up: false });
    // Fisher-Yates
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const tableau = [[], [], [], [], [], [], []];
    let k = 0;
    for (let col = 0; col < 7; col++) {
      for (let n = 0; n <= col; n++) {
        const c = deck[k++];
        c.up = (n === col);
        tableau[col].push(c);
      }
    }
    const stock = deck.slice(k);
    stock.forEach((c) => (c.up = false));
    game = { stock, waste: [], foundations: [[], [], [], []], tableau, moves: 0, won: false };
  }

  function cardFace(c) {
    const el = document.createElement("div");
    el.className = "scard " + (c.up ? "faceup " + (isRed(c.suit) ? "red" : "black") : "facedown");
    if (c.up) {
      const r = RANKS[c.rank], s = SUITS[c.suit];
      el.innerHTML =
        `<div class="corner tl">${r}<span class="s">${s}</span></div>` +
        `<div class="pip">${s}</div>` +
        `<div class="corner br">${r}<span class="s">${s}</span></div>`;
    }
    return el;
  }

  function render() {
    board.querySelectorAll(".sol-pile, .sol-col").forEach((p) => {
      // keep the slot, clear cards
      p.querySelectorAll(".scard").forEach((c) => c.remove());
    });
    const up = parseInt(getComputedStyle(board).getPropertyValue("--up")) || 26;
    const down = parseInt(getComputedStyle(board).getPropertyValue("--down")) || 10;

    // stock
    const stockPile = pileEl("stock");
    game.stock.forEach((c, i) => {
      const el = cardFace({ ...c, up: false });
      el.style.top = "0px";
      stockPile.appendChild(el);
      if (i === game.stock.length - 1) el.classList.add("draggable");
    });
    stockPile.onclick = drawFromStock;

    // waste (show top, draggable)
    const wastePile = pileEl("waste");
    game.waste.forEach((c, i) => {
      const el = cardFace(c);
      el.style.top = "0px";
      wastePile.appendChild(el);
      if (i === game.waste.length - 1) {
        el.classList.add("draggable");
        attachDrag(el, { kind: "waste" }, i);
        el.ondblclick = () => autoToFoundation({ kind: "waste" });
      }
    });

    // foundations
    for (let f = 0; f < 4; f++) {
      const fp = pileEl("foundation", f);
      game.foundations[f].forEach((c, i) => {
        const el = cardFace(c);
        el.style.top = "0px";
        fp.appendChild(el);
        if (i === game.foundations[f].length - 1) attachDrag(el, { kind: "foundation", i: f }, i);
      });
    }

    // tableau
    for (let t = 0; t < 7; t++) {
      const col = colEl(t);
      let y = 0;
      game.tableau[t].forEach((c, i) => {
        const el = cardFace(c);
        el.style.top = y + "px";
        col.appendChild(el);
        if (c.up) {
          el.classList.add("draggable");
          attachDrag(el, { kind: "tableau", i: t }, i);
          el.ondblclick = () => autoToFoundation({ kind: "tableau", i: t }, i);
        }
        y += c.up ? up : down;
      });
    }

    status.textContent = `Moves: ${game.moves}`;
    if (game.won) showWin();
  }

  function pileEl(kind, i) {
    const sel = i == null ? `.sol-pile[data-pile="${kind}"]` : `.sol-pile[data-pile="${kind}"][data-i="${i}"]`;
    return board.querySelector(sel);
  }
  function colEl(i) { return board.querySelector(`.sol-col[data-i="${i}"]`); }

  /* ---------- stock / draw ---------- */
  function drawFromStock() {
    if (game.stock.length) {
      const c = game.stock.pop();
      c.up = true;
      game.waste.push(c);
      game.moves++;
    } else if (game.waste.length) {
      // recycle waste back to stock
      while (game.waste.length) {
        const c = game.waste.pop();
        c.up = false;
        game.stock.push(c);
      }
    }
    render();
  }

  /* ---------- move validation ---------- */
  function canStackTableau(moving, destTop) {
    if (!destTop) return moving.rank === 13;            // only King on empty column
    return destTop.up && isRed(destTop.suit) !== isRed(moving.suit) && destTop.rank === moving.rank + 1;
  }
  function canStackFoundation(moving, destTop, fSuit) {
    if (!destTop) return moving.rank === 1;             // Ace starts
    return destTop.suit === moving.suit && destTop.rank === moving.rank - 1;
  }

  function takeFrom(src, fromIndex) {
    // returns the array of moving cards (does NOT mutate yet)
    if (src.kind === "waste") return game.waste.slice(-1);
    if (src.kind === "foundation") return game.foundations[src.i].slice(-1);
    if (src.kind === "tableau") return game.tableau[src.i].slice(fromIndex);
    return [];
  }
  function removeFrom(src, count) {
    if (src.kind === "waste") return game.waste.splice(-count);
    if (src.kind === "foundation") return game.foundations[src.i].splice(-count);
    if (src.kind === "tableau") {
      const arr = game.tableau[src.i];
      const out = arr.splice(arr.length - count);
      // flip newly exposed card
      if (arr.length && !arr[arr.length - 1].up) arr[arr.length - 1].up = true;
      return out;
    }
  }

  function tryDrop(src, fromIndex, dest) {
    const moving = takeFrom(src, fromIndex);
    if (!moving.length) return false;
    const head = moving[0];

    if (dest.kind === "foundation") {
      if (moving.length !== 1) return false;
      const f = game.foundations[dest.i];
      if (!canStackFoundation(head, f[f.length - 1])) return false;
      removeFrom(src, 1);
      f.push(head);
      game.moves++;
      checkWin();
      return true;
    }
    if (dest.kind === "tableau") {
      const col = game.tableau[dest.i];
      if (!canStackTableau(head, col[col.length - 1])) return false;
      const cards = removeFrom(src, moving.length);
      col.push(...cards);
      game.moves++;
      return true;
    }
    return false;
  }

  function autoToFoundation(src, fromIndex) {
    const moving = takeFrom(src, fromIndex);
    if (moving.length !== 1) {
      // for tableau, only the very top card can auto-foundation
      if (src.kind === "tableau" && fromIndex !== game.tableau[src.i].length - 1) return;
    }
    const card = src.kind === "tableau" ? game.tableau[src.i][game.tableau[src.i].length - 1]
               : src.kind === "waste" ? game.waste[game.waste.length - 1]
               : game.foundations[src.i][game.foundations[src.i].length - 1];
    if (!card) return;
    for (let f = 0; f < 4; f++) {
      const top = game.foundations[f][game.foundations[f].length - 1];
      if (canStackFoundation(card, top)) {
        if (tryDrop(src, src.kind === "tableau" ? game.tableau[src.i].length - 1 : 0, { kind: "foundation", i: f })) {
          render();
          return;
        }
      }
    }
  }

  function checkWin() {
    if (game.foundations.every((f) => f.length === 13)) game.won = true;
  }

  /* ---------- drag & drop ---------- */
  function attachDrag(el, src, index) {
    el.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      startDrag(e, src, index, el);
    });
  }

  function startDrag(e, src, fromIndex, el) {
    const moving = takeFrom(src, fromIndex);
    if (!moving.length || !moving[0].up) return;

    const ghost = document.createElement("div");
    ghost.className = "sol-drag";
    // the ghost lives on <body>, outside .sol-board — carry the card-size vars over
    // or the cards collapse to 0 (white backing disappears) mid-drag
    const cs = getComputedStyle(board);
    ["--cw", "--ch", "--up", "--down"].forEach((v) => ghost.style.setProperty(v, cs.getPropertyValue(v).trim()));
    const up = parseInt(cs.getPropertyValue("--up")) || 26;
    moving.forEach((c, i) => {
      const g = cardFace(c);
      g.style.top = i * up + "px";
      ghost.appendChild(g);
    });
    document.body.appendChild(ghost);

    const rect = el.getBoundingClientRect();
    const offX = e.clientX - rect.left, offY = e.clientY - rect.top;
    const place = (ev) => { ghost.style.left = ev.clientX - offX + "px"; ghost.style.top = ev.clientY - offY + "px"; };
    place(e);

    // dim the source cards
    const srcEls = sourceEls(src, fromIndex);
    srcEls.forEach((s) => s.classList.add("dragging-src"));

    drag = { src, fromIndex, ghost, moving };

    const move = (ev) => {
      place(ev);
      highlightDrop(ev);
    };
    const upFn = (ev) => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", upFn);
      ghost.remove();
      clearDropHighlight();
      const dest = dropTargetAt(ev);
      let ok = false;
      if (dest) ok = tryDrop(src, fromIndex, dest);
      drag = null;
      render();
      if (ok && game.won) showWin();
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", upFn);
  }

  function sourceEls(src, fromIndex) {
    let pile;
    if (src.kind === "tableau") pile = colEl(src.i);
    else if (src.kind === "waste") pile = pileEl("waste");
    else pile = pileEl("foundation", src.i);
    const cards = [...pile.querySelectorAll(".scard")];
    if (src.kind === "tableau") return cards.slice(fromIndex);
    return cards.slice(-1);
  }

  function dropTargetAt(ev) {
    // check tableau columns and foundations by bounding rect of their pile/col
    const cands = [...board.querySelectorAll('.sol-col, .sol-pile[data-pile="foundation"]')];
    for (const c of cands) {
      const r = c.getBoundingClientRect();
      // generous vertical range for columns
      if (ev.clientX >= r.left - 6 && ev.clientX <= r.right + 6 && ev.clientY >= r.top - 6 && ev.clientY <= r.bottom + 40) {
        if (c.classList.contains("sol-col")) return { kind: "tableau", i: +c.dataset.i };
        return { kind: "foundation", i: +c.dataset.i };
      }
    }
    return null;
  }

  function highlightDrop(ev) {
    clearDropHighlight();
    const dest = dropTargetAt(ev);
    if (!dest || !drag) return;
    const head = drag.moving[0];
    let ok = false, el = null;
    if (dest.kind === "tableau") {
      const col = game.tableau[dest.i];
      ok = canStackTableau(head, col[col.length - 1]);
      el = colEl(dest.i);
    } else {
      const f = game.foundations[dest.i];
      ok = drag.moving.length === 1 && canStackFoundation(head, f[f.length - 1]);
      el = pileEl("foundation", dest.i);
    }
    if (ok && el) el.classList.add("drop-ok");
  }
  function clearDropHighlight() {
    board.querySelectorAll(".drop-ok").forEach((e) => e.classList.remove("drop-ok"));
  }

  /* ---------- win ---------- */
  function showWin() {
    if (board.querySelector(".sol-win")) return;
    const w = document.createElement("div");
    w.className = "sol-win";
    w.innerHTML = `<div class="panel"><h2>♠ u win!! ♥</h2>` +
      `<p>nice 1 ledge, ur well good at this :)</p>` +
      `<button class="sol-newbtn">Deal Again</button></div>`;
    w.querySelector(".sol-newbtn").onclick = () => { newGame(); render(); };
    board.appendChild(w);
    if (window.__msnSound) window.__msnSound("win");
  }

  /* ---------- window ---------- */
  function buildBoard() {
    const b = document.createElement("div");
    b.className = "sol-board";
    const top = document.createElement("div");
    top.className = "sol-top";
    top.innerHTML =
      `<div class="sol-pile" data-pile="stock"><div class="sol-slot stock-recycle">↻</div></div>` +
      `<div class="sol-pile" data-pile="waste"><div class="sol-slot"></div></div>` +
      `<div class="sol-spacer"></div>` +
      [0, 1, 2, 3].map((i) => `<div class="sol-pile" data-pile="foundation" data-i="${i}"><div class="sol-slot foundation"></div></div>`).join("");
    const tab = document.createElement("div");
    tab.className = "sol-tableau";
    tab.innerHTML = [0, 1, 2, 3, 4, 5, 6].map((i) => `<div class="sol-col" data-i="${i}"><div class="sol-slot"></div></div>`).join("");
    b.appendChild(top);
    b.appendChild(tab);
    return b;
  }

  window.openSolitaire = function () {
    if (win) {
      win.style.display = "flex";
      win.style.zIndex = (typeof zTop !== "undefined") ? ++zTop : 200;
      return;
    }
    win = document.createElement("div");
    win.className = "window sol-window";
    win.style.zIndex = (typeof zTop !== "undefined") ? ++zTop : 200;
    win.innerHTML =
      `<div class="titlebar">` +
        `<span class="tb-icon">♠</span>` +
        `<span class="tb-title">Solitaire</span>` +
        `<span class="tb-buttons">` +
          `<button class="tb-btn" data-a="min">_</button>` +
          `<button class="tb-btn tb-close" data-a="close">✕</button>` +
        `</span>` +
      `</div>` +
      `<div class="sol-menubar"><span data-a="new">Game</span><span data-a="help">Help</span></div>`;
    const body = buildBoard();
    win.appendChild(body);
    const toolbar = document.createElement("div");
    toolbar.className = "sol-toolbar";
    toolbar.innerHTML = `<button data-a="new">New Game</button><span class="sol-status">Moves: 0</span>`;
    win.appendChild(toolbar);

    document.getElementById("desktop").appendChild(win);
    board = body;
    status = toolbar.querySelector(".sol-status");

    // centre-ish on screen, draggable window
    win.style.left = Math.max(20, (window.innerWidth - 620) / 2) + "px";
    win.style.top = Math.max(20, (window.innerHeight - 540) / 3) + "px";

    if (typeof makeDraggable === "function") makeDraggable(win, win.querySelector(".titlebar"));
    win.addEventListener("mousedown", () => { if (typeof zTop !== "undefined") win.style.zIndex = ++zTop; });

    win.querySelector('[data-a="close"]').onclick = () => { win.style.display = "none"; };
    win.querySelector('[data-a="min"]').onclick = () => { win.style.display = "none"; };
    win.querySelectorAll('[data-a="new"]').forEach((b) => (b.onclick = () => { newGame(); render(); }));
    win.querySelector('[data-a="help"]').onclick = () => {
      const msg = "• click the deck (top-left) to flip cards<br>" +
        "• drag cards onto a card one higher n the opposite colour<br>" +
        "• double-click to send a card to the top-right piles<br>" +
        "• build A&rarr;K of each suit up top to win<br><br>gd luck :)";
      if (window.msnDialog) window.msnDialog({ title: "How to play Solitaire", titleIcon: "♠", icon: "♠", html: msg, width: 360 });
      else alert(msg.replace(/<br>/g, "\n").replace(/<[^>]+>/g, ""));
    };

    newGame();
    render();
  };
})();
