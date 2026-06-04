"use strict";
/* ============================================================
 *  Fake LimeWire (~2004). Comedy P2P. window.openLimeWire().
 *  Search -> dodgy results -> slow 56k downloads + virus gags.
 * ============================================================ */
(function () {
  const ARTISTS = ["Eminem", "50 Cent", "Busted", "McFly", "Blink 182", "Linkin Park",
    "Girls Aloud", "Outkast", "Nelly", "Dizzee Rascal", "Avril Lavigne", "Gwen Stefani",
    "Usher", "Sum 41", "Black Eyed Peas", "The Streets", "Coldplay", "Snoop Dogg", "Westlife"];
  const SPEEDS = ["56K", "56K", "ISDN", "Cable", "DSL", "T1", "T3"];
  const BITS = ["96", "128", "128", "160", "192", "256"];
  const JUNK = [
    "FREE_iPOD_NANO_click_here.exe", "BonziBUDDY_setup.exe", "kazaa_lite_k++.exe",
    "matrix_screensaver.scr", "NOT_A_VIRUS_trust_me.exe", "WinXP_activation_crack.exe",
    "Paris_Hilton_no_wait.exe", "smiley_central_toolbar.exe", "RuneScape_autominer.exe",
  ];

  let win = null, resultsEl = null, dlListEl = null, input = null, typeSel = null;
  let selected = null;
  const rnd = (n) => Math.floor(Math.random() * n);
  const pick = (a) => a[rnd(a.length)];

  function genResults(q) {
    q = (q || "").trim() || "music";
    const out = [];
    const variants = [
      `${q}.mp3`,
      `${q} (radio edit).mp3`,
      `${pick(ARTISTS)} - ${q}.mp3`,
      `${q} - ${pick(ARTISTS)} [LIVE 2003].wma`,
      `${q}_FULL_ALBUM.zip`,
      `${q} ft ${pick(ARTISTS)}.mp3`,
      `${q} (mislabeled lol its ${pick(ARTISTS)}).mp3`,
      `${q.replace(/\s+/g, "_")}_hi_quality.mp3`,
      `01 - ${q}.mp3`,
      `${q} remix DJ ${pick(["Daz", "Sammy", "Kez"])}.mp3`,
    ];
    const n = 8 + rnd(5);
    for (let i = 0; i < n; i++) {
      let name, danger = false;
      if (Math.random() < 0.28) { name = pick(JUNK); danger = true; }
      else name = pick(variants);
      if (!danger && Math.random() < 0.12) { name = name.replace(/\.(mp3|wma)$/, ".$1.exe"); danger = true; }
      const ext = (name.split(".").pop() || "mp3").toLowerCase();
      out.push({
        name, danger, ext,
        quality: danger ? 0 : 1 + rnd(5),
        sources: 1 + rnd(98),
        size: danger ? (0.2 + Math.random() * 1.5).toFixed(1) : (2 + Math.random() * 6).toFixed(1),
        speed: pick(SPEEDS),
        bitrate: danger ? "—" : pick(BITS),
      });
    }
    return out;
  }

  function qbars(q) {
    let s = '<span class="qbars">';
    for (let i = 0; i < 5; i++) s += `<span class="qbar${i < q ? " on" : ""}"></span>`;
    return s + "</span>";
  }

  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

  function doSearch() {
    selected = null;
    const q = input.value;
    const rows = genResults(q);
    let html =
      `<table class="lw-table"><thead><tr>` +
      `<th>Quality</th><th>&#9733;</th><th>Name</th><th>Type</th><th>Size</th><th>Speed</th><th>Bitrate</th>` +
      `</tr></thead><tbody>`;
    rows.forEach((r, i) => {
      html += `<tr class="lw-row${r.danger ? " danger" : ""}" data-i="${i}">` +
        `<td>${qbars(r.quality)}</td>` +
        `<td>${r.sources}</td>` +
        `<td class="name" title="${esc(r.name)}">${esc(r.name)}</td>` +
        `<td>${esc(r.ext)}</td>` +
        `<td>${r.size} MB</td>` +
        `<td>${r.speed}</td>` +
        `<td>${r.bitrate === "—" ? "—" : r.bitrate + " kbps"}</td>` +
        `</tr>`;
    });
    html += "</tbody></table>";
    resultsEl.innerHTML = html;
    resultsEl._rows = rows;

    resultsEl.querySelectorAll(".lw-row").forEach((tr) => {
      tr.onclick = () => {
        resultsEl.querySelectorAll(".lw-row.sel").forEach((x) => x.classList.remove("sel"));
        tr.classList.add("sel");
        selected = rows[+tr.dataset.i];
      };
      tr.ondblclick = () => download(rows[+tr.dataset.i]);
    });
  }

  async function download(r) {
    if (!r) return;
    if (r.danger && window.msnDialog) {
      const ans = await window.msnDialog({
        title: "Security Warning", titleIcon: "⚠️", icon: "⚠️", width: 380,
        html: `<b>${esc(r.name)}</b><br><br>this file might contain a virus or be corrupt or be totally not what it says.<br><br>download anyway??`,
        buttons: [{ label: "lol yeah", value: "y", primary: true }, { label: "nah", value: "n" }],
      });
      if (ans !== "y") return;
    }
    addDownload(r);
  }

  function addDownload(r) {
    const empty = dlListEl.querySelector(".lw-dl-empty");
    if (empty) empty.remove();
    const row = document.createElement("div");
    row.className = "lw-dl" + (r.danger ? " danger" : "");
    row.innerHTML =
      `<span class="nm" title="${esc(r.name)}">${esc(r.name)}</span>` +
      `<span class="lw-prog"><i></i></span>` +
      `<span class="st">starting...</span>`;
    dlListEl.appendChild(row);
    const bar = row.querySelector("i");
    const st = row.querySelector(".st");
    if (window.__msnSound) window.__msnSound("msgOut");

    let pct = 0;
    const slow = r.speed === "56K" || r.speed === "ISDN";
    const tick = () => {
      // classic stall, worse near the end (the 99% meme)
      const stallChance = pct > 95 ? 0.4 : 0.14;
      if (Math.random() < stallChance) {
        st.textContent = pct > 95 ? "stalled at " + pct + "% :(" : "needing more sources...";
        st.className = "st stall";
        return setTimeout(tick, 700 + rnd(900));
      }
      pct = Math.min(100, pct + (slow ? 2 + rnd(6) : 6 + rnd(12)));
      bar.style.width = pct + "%";
      const kbps = slow ? (3 + rnd(4)) : (20 + rnd(40));
      st.className = "st";
      st.textContent = pct + "%  (" + kbps + " kb/s)";
      if (pct >= 100) {
        st.textContent = "Done :)"; st.className = "st done";
        if (r.danger && window.msnDialog) {
          window.msnDialog({
            title: "C:\\WINDOWS\\system32", titleIcon: "💀", icon: "💀", width: 360,
            html: `downloaded <b>${esc(r.name)}</b>!<br><br>ur PC now has 53 new viruses :D<br><i>(jk... or am i 😈)</i>`,
          });
        }
        return;
      }
      setTimeout(tick, slow ? 650 + rnd(700) : 450 + rnd(450));
    };
    setTimeout(tick, 500);
  }

  window.openLimeWire = function () {
    if (win) {
      win.style.display = "flex";
      win.style.zIndex = (typeof zTop !== "undefined") ? ++zTop : 200;
      return;
    }
    win = document.createElement("div");
    win.className = "window lw-window";
    win.style.zIndex = (typeof zTop !== "undefined") ? ++zTop : 200;
    win.innerHTML =
      `<div class="titlebar">` +
        `<span class="tb-icon">🍋</span><span class="tb-title">LimeWire</span>` +
        `<span class="tb-buttons">` +
          `<button class="tb-btn" data-a="min">_</button>` +
          `<button class="tb-btn tb-close" data-a="close">✕</button>` +
        `</span></div>` +
      `<div class="lw-tabs">` +
        `<span class="lw-tab active">Search</span><span class="lw-tab">Monitor</span>` +
        `<span class="lw-tab">Library</span><span class="lw-tab">Connection</span></div>` +
      `<div class="lw-searchbar">` +
        `<span class="lw-logo">🍋</span><span class="lw-title-txt">LimeWire</span>` +
        `<input type="text" placeholder="search for music, films, anything..." />` +
        `<select><option>Audio</option><option>Video</option><option>Images</option>` +
          `<option>Documents</option><option>Programs</option><option>Any Type</option></select>` +
        `<button class="lw-search-btn">Search</button></div>` +
      `<div class="lw-body">` +
        `<div class="lw-results"><div class="lw-empty">🔎 type sumthing n hit Search to find ur choons<br><small>(half of em are viruses lol)</small></div></div>` +
        `<div class="lw-toolbar2"><button class="lw-dlbtn">Download</button>` +
          `<span class="lw-hint">double-click a result to download • be careful what u click ;)</span></div>` +
        `<div class="lw-downloads"><div class="lw-dl-head">Downloads</div>` +
          `<div class="lw-dl-list"><div class="lw-dl-empty">no downloads yet</div></div></div>` +
      `</div>`;

    document.getElementById("desktop").appendChild(win);
    resultsEl = win.querySelector(".lw-results");
    dlListEl = win.querySelector(".lw-dl-list");
    input = win.querySelector(".lw-searchbar input");
    typeSel = win.querySelector(".lw-searchbar select");

    win.style.left = Math.max(20, (window.innerWidth - 640) / 2) + "px";
    win.style.top = Math.max(20, (window.innerHeight - 480) / 3) + "px";
    if (typeof makeDraggable === "function") makeDraggable(win, win.querySelector(".titlebar"));
    win.addEventListener("mousedown", () => { if (typeof zTop !== "undefined") win.style.zIndex = ++zTop; });

    win.querySelector('[data-a="close"]').onclick = () => { win.style.display = "none"; };
    win.querySelector('[data-a="min"]').onclick = () => { win.style.display = "none"; };
    win.querySelector(".lw-search-btn").onclick = doSearch;
    win.querySelector(".lw-dlbtn").onclick = () => download(selected);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") doSearch(); });
    win.querySelectorAll(".lw-tab").forEach((t) => {
      t.onclick = () => { win.querySelectorAll(".lw-tab").forEach((x) => x.classList.remove("active")); t.classList.add("active"); };
    });

    input.focus();
  };
})();
