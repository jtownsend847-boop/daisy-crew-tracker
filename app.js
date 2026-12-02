// GTA Crew Tracker: Discord login + Google Sheets (via Apps Script) storage.
(() => {
  const CFG = window.TRACKER_CONFIG || {};
  const REDIRECT_URI = location.origin + location.pathname;
  const TOKEN_KEY = "crewTracker.token";
  const STATE_KEY = "crewTracker.oauthState";

  // Category totals from the GTABase GTA 6 interactive map (found-able categories), December 2026.
  const GROUPS = [
    ["Personal", [["Garages",21],["Safehouses",5]]],
    ["Robberies", [["Banks",22],["Fences",14],["Illegal Operations",40],["Kitty Litter Labs",20],["Payday Loans",7],["Safes",309],["Smash 'n' Grabs",35],["Towable ATMs",127]]],
    ["Activities", [["Arcade Machines",31],["BASE Jumps",25],["Basketball",100],["Car Meet",3],["Drone Races",42],["Fishing Spots",36],["Gang Compound",2],["Golf",3],["Gym",9],["Hunting Spots",32],["Knife Flights",40],["Meditations",11],["Mini Golf",3],["Pool",17],["Race Challenges",13],["Races",41],["Random Events",564],["Shooting Range",15],["Stunt Jumps",130],["Under the Bridge",202]]],
    ["Collectibles", [["1010 Murals",5],["Ahol Street Art",113],["Book Swaps",7],["Cocaine Flamingos",114],["Comics",6],["Hidden Package",196],["Luxury Watches",37],["Magazines & Books",46],["Messages in a Bottle",6],["Meteorites",154],["SCOOP Containers",208],["Shipwrecks",8],["Style Magazines",45],["Treasures",53],["Underwater Discoveries",33],["Unique Playlists",7],["Waink: Curiosities",36],["Waink: Landmarks",31],["Waink: No Flusher Tags",17],["Waink: Peewees Billboards",4],["Waink: Sculptures",23],["Yellow Loot Boxes",723]]],
    ["Collectible Cards", [["America's Next Top Hooker",25],["Backyard Wrestling",13],["Delights Dancers",20],["Ed Comics Universe",36],["Jack of Hearts Dancers",36],["Liberty City Penetrators",24],["Liberty City Swingers",25],["Liberty City Wrath",25],["Los Santos Corkers",24],["Los Santos Panic",24],["Los Santos Pounders",24],["Nine1Nine Dancers",36],["Right Wing: America's Hero",36],["The Legends of Ratface",36],["Vice City Club De Fútbol",30],["Vice City Flamingos",25],["Vice City Manatees",24],["Vice City Narcos",25]]],
    ["Vehicles", [["Airports & Airfields",10],["Car Washes",6],["Ferry Terminals",2],["Helipads",53],["Marinas",18],["Mod Shops",14],["Parking Garages",29],["Pay 'n' Sprays",19],["Standout Vehicles",259],["Train & Metro Stations",31],["Vehicle Rentals",7],["Vehicle Requests",17],["Vehicle Spawns",268],["Wyman's Classic Cars",15]]],
    ["Weapons & Items", [["Ammu-Nations",24],["Parachute Pickups",24],["Unique Weapons",120],["Weapon Pickups",138]]],
    ["Animals", [["Hunting",61],["Fishing",35],["Mammals",18],["Cats & Dogs",34],["Reptiles & Amphibians",6],["Birds",60],["Aquatic",18],["Other Animals",23]]],
    ["Style", [["Casual & Streetwear",18],["Sportswear",11],["Formal Wear",10],["Souvenirs & Swimwear",24],["Thrift Stores",5],["Outfit Pickups",20],["Electronics",18],["Footwear",17],["Hair & Beauty",18],["Phone Store",1],["Tattoos",11]]],
    ["Food & Drink", [["Bars",141],["Cafes & Takeout",115],["Convenience Stores",73],["Fast Food",36],["Liquor Stores",14],["Nightclub",5],["Street Food",164]]],
    ["Local Places", [["Cities & Towns",15],["Easter Eggs",161],["Fire Stations",17],["Hospitals",8],["Landmarks",58],["Police Stations",20]]],
  ];
  const slug = s => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const CATS = [];
  GROUPS.forEach(([g, items]) => items.forEach(([name, total]) => CATS.push({ id: slug(name), name, total, group: g })));
  const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));
  const GRAND = CATS.reduce((a, c) => a + c.total, 0);

  const $ = id => document.getElementById(id);
  const state = { token: null, me: null, mine: {}, players: [], search: "", hideDone: false, startedOnly: false };
  const clamp = (c, n) => Math.max(0, Math.min(c.total, Math.floor(Number(n) || 0)));
  const found = counts => CATS.reduce((a, c) => a + clamp(c, counts?.[c.id] || 0), 0);
  const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  function setStatus(text, kind) { const s = $("status"); s.textContent = text || ""; s.className = "status" + (kind ? " " + kind : ""); }

  $("mapLink").href = CFG.MAP_URL || "https://www.gtabase.com/gta-6/map/";

  // ---------- Discord login (OAuth2 implicit grant) ----------
  function login() {
    const st = crypto.getRandomValues(new Uint32Array(4)).join("-");
    sessionStorage.setItem(STATE_KEY, st);
    const u = new URL("https://discord.com/oauth2/authorize");
    u.searchParams.set("client_id", CFG.DISCORD_CLIENT_ID);
    u.searchParams.set("response_type", "token");
    u.searchParams.set("redirect_uri", REDIRECT_URI);
    u.searchParams.set("scope", "identify guilds");
    u.searchParams.set("state", st);
    location.assign(u.toString());
  }
  function logout() {
    localStorage.removeItem(TOKEN_KEY);
    state.token = null; state.me = null;
    showGate("Logged out", "Log back in with Discord to keep tracking.");
  }
  function readTokenFromUrl() {
    if (!location.hash.includes("access_token")) return null;
    const p = new URLSearchParams(location.hash.slice(1));
    history.replaceState(null, "", location.pathname + location.search);
    const expected = sessionStorage.getItem(STATE_KEY);
    sessionStorage.removeItem(STATE_KEY);
    if (!expected || p.get("state") !== expected) return null;
    const token = p.get("access_token");
    const expiresIn = Number(p.get("expires_in")) || 3600;
    if (!token) return null;
    const saved = { token, exp: Date.now() + (expiresIn - 60) * 1000 };
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify(saved)); } catch (_) {}
    return token;
  }
  function savedToken() {
    try {
      const s = JSON.parse(localStorage.getItem(TOKEN_KEY) || "null");
      if (s && s.token && s.exp > Date.now()) return s.token;
    } catch (_) {}
    return null;
  }

  // ---------- API (Google Apps Script) ----------
  async function api(action, extra) {
    if (!CFG.API_URL) throw { code: "not_configured" };
    // text/plain body keeps this a "simple" request, so the browser doesn't need a CORS preflight.
    const res = await fetch(CFG.API_URL, { method: "POST", body: JSON.stringify({ action, token: state.token, ...extra }) });
    const data = await res.json().catch(() => ({ ok: false, error: "bad_response" }));
    if (!data.ok) throw { code: data.error || "unknown", message: data.message };
    return data;
  }

  // ---------- views ----------
  function showGate(title, text, buttonText = "Log in with Discord") {
    $("gate").hidden = false; $("groups").hidden = true;
    ["crew", "overall", "controls"].forEach(id => ($(id).hidden = true));
    $("meChip").hidden = true; $("logoutBtn").hidden = true;
    $("gateTitle").textContent = title; $("gateText").textContent = text;
    $("loginBtn").textContent = buttonText; $("loginBtn").hidden = !buttonText;
    setStatus("");
  }
  function showApp() {
    $("gate").hidden = true; $("groups").hidden = false;
    ["crew", "overall", "controls"].forEach(id => ($(id).hidden = false));
    $("meChip").hidden = false; $("logoutBtn").hidden = false;
    $("meName").textContent = state.me.name;
    $("meAvatar").src = state.me.avatar;
  }

  function buildGroups() {
    const host = $("groups"); host.textContent = "";
    for (const [g, items] of GROUPS) {
      const sec = document.createElement("section"); sec.className = "group";
      const head = document.createElement("div"); head.className = "ghead";
      const h2 = document.createElement("h2"); h2.textContent = g;
      const gs = document.createElement("span"); gs.className = "gsum";
      head.append(h2, gs);
      const rows = document.createElement("div"); rows.className = "rows";
      for (const [name] of items) {
        const c = CAT[slug(name)];
        const row = document.createElement("div"); row.className = "row"; row.dataset.cat = c.id;
        row.innerHTML = `<div class="name"><span class="nm"></span><small></small></div>
          <div class="prog"><div class="count"></div><div class="bar"><span></span></div></div>
          <div class="stepper"><button type="button" class="minus" aria-label="One fewer">−</button>
          <input type="number" inputmode="numeric" min="0"><button type="button" class="plus" aria-label="One more">+</button></div>`;
        row.querySelector(".nm").textContent = c.name;
        const input = row.querySelector("input");
        input.max = String(c.total); input.setAttribute("aria-label", c.name + " found");
        rows.append(row);
      }
      sec.append(head, rows); host.append(sec);
    }
    const empty = document.createElement("p"); empty.className = "empty"; empty.id = "empty"; empty.hidden = true;
    empty.textContent = "No categories match. Clear the search or turn off the filters.";
    host.append(empty);
  }

  function render() {
    const q = state.search.trim().toLowerCase();
    const others = state.players.filter(p => p.id !== state.me?.id);
    let anyVisible = false;
    for (const sec of document.querySelectorAll(".group")) {
      let gF = 0, gT = 0, vis = 0;
      for (const row of sec.querySelectorAll(".row")) {
        const c = CAT[row.dataset.cat];
        const mine = clamp(c, state.mine[c.id] || 0);
        gF += mine; gT += c.total;
        const done = mine >= c.total;
        row.classList.toggle("complete", done);
        let best = null, bestN = 0;
        for (const p of others) { const v = clamp(c, p.counts?.[c.id] || 0); if (v > bestN) { bestN = v; best = p; } }
        const small = row.querySelector("small"); small.textContent = "";
        if (best) { const b = document.createElement("span"); b.className = "best"; b.textContent = `${best.name}: ${bestN}`; small.append("Crew best ", b); }
        else small.textContent = `${c.total} to find`;
        const count = row.querySelector(".count"); count.textContent = "";
        const bb = document.createElement("b"); bb.textContent = String(mine);
        count.append(bb, ` / ${c.total} · ${pct(mine, c.total)}%`);
        const bar = row.querySelector(".bar"); bar.classList.toggle("done", done);
        bar.firstElementChild.style.width = pct(mine, c.total) + "%";
        const input = row.querySelector("input");
        if (document.activeElement !== input) input.value = String(mine);
        row.querySelector(".minus").disabled = mine <= 0;
        row.querySelector(".plus").disabled = done;
        const match = !q || c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q);
        const visible = match && !(state.hideDone && done) && !(state.startedOnly && mine === 0);
        row.hidden = !visible; if (visible) vis++;
      }
      sec.querySelector(".gsum").textContent = `${gF} / ${gT} · ${pct(gF, gT)}%`;
      sec.hidden = vis === 0; if (vis) anyVisible = true;
    }
    $("empty").hidden = anyVisible;
    const f = found(state.mine);
    $("overallNum").textContent = pct(f, GRAND) + "%";
    $("overallLbl").textContent = `Your 100% progress · ${f.toLocaleString()} of ${GRAND.toLocaleString()} found`;
    $("overallBar").firstElementChild.style.width = pct(f, GRAND) + "%";
    renderCrew();
  }

  function renderCrew() {
    const host = $("crew"); host.textContent = "";
    const list = state.players.slice();
    if (state.me && !list.some(p => p.id === state.me.id)) list.push({ ...state.me, counts: state.mine });
    list.forEach(p => { if (p.id === state.me?.id) p.counts = state.mine; });
    list.sort((a, b) => found(b.counts) - found(a.counts));
    for (const p of list) {
      const chip = document.createElement("div"); chip.className = "member" + (p.id === state.me?.id ? " me" : "");
      const img = document.createElement("img"); img.alt = ""; if (/^https:\/\//.test(p.avatar || "")) img.src = p.avatar;
      const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = p.id === state.me?.id ? `${p.name} (you)` : p.name;
      const pc = document.createElement("span"); pc.className = "pc";
      const f = found(p.counts); const b = document.createElement("b"); b.textContent = pct(f, GRAND) + "%";
      pc.append(b, ` · ${f.toLocaleString()} found`);
      chip.append(img, nm, pc); host.append(chip);
    }
  }

  // ---------- saving ----------
  let saveTimer = null, saving = false, dirty = false;
  function queueSave() { dirty = true; setStatus("Saving…"); clearTimeout(saveTimer); saveTimer = setTimeout(flush, 800); }
  async function flush() {
    if (saving || !dirty) return;
    saving = true; dirty = false;
    const counts = {};
    for (const c of CATS) { const v = clamp(c, state.mine[c.id] || 0); if (v) counts[c.id] = v; }
    try {
      const data = await api("save", { counts });
      applyPlayers(data.players, false);
      setStatus("Saved", "ok");
    } catch (e) {
      handleError(e, true);
    } finally {
      saving = false;
      if (dirty) { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 400); }
    }
  }
  function setMine(id, value) {
    const v = clamp(CAT[id], value);
    if ((state.mine[id] || 0) === v) { render(); return; }
    state.mine = { ...state.mine, [id]: v };
    render(); queueSave();
  }

  function applyPlayers(players, takeMine) {
    state.players = Array.isArray(players) ? players : [];
    if (takeMine) { const me = state.players.find(p => p.id === state.me?.id); state.mine = { ...(me?.counts || {}) }; }
    render();
  }

  function handleError(e, duringSave) {
    const code = e?.code;
    if (code === "not_signed_in") { localStorage.removeItem(TOKEN_KEY); showGate("Your login expired", "Log in with Discord again to keep tracking."); return; }
    if (code === "not_member") { localStorage.removeItem(TOKEN_KEY); showGate("This tracker is for Daisy's House", "Your Discord account isn't in the Daisy's House server. Join the server, then log in again.", "Try again"); return; }
    if (code === "not_configured") { showGate("Almost ready", "The tracker's storage isn't connected yet. Check back soon.", ""); return; }
    setStatus(duringSave ? "Couldn't save just now. Your changes are still on screen; make another change to retry." : "Couldn't load crew progress. Refresh to try again.", "err");
  }

  // ---------- events ----------
  function wire() {
    $("loginBtn").addEventListener("click", login);
    $("logoutBtn").addEventListener("click", logout);
    const groups = $("groups");
    groups.addEventListener("click", e => {
      const btn = e.target.closest(".stepper button"); if (!btn) return;
      const id = btn.closest(".row").dataset.cat; const cur = state.mine[id] || 0;
      setMine(id, btn.classList.contains("plus") ? cur + 1 : cur - 1);
    });
    groups.addEventListener("change", e => { if (e.target.matches(".stepper input")) setMine(e.target.closest(".row").dataset.cat, e.target.value); });
    groups.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches(".stepper input")) e.target.blur(); });
    $("search").addEventListener("input", e => { state.search = e.target.value; render(); });
    $("hideDone").addEventListener("change", e => { state.hideDone = e.target.checked; render(); });
    $("startedOnly").addEventListener("change", e => { state.startedOnly = e.target.checked; render(); });
  }

  // ---------- boot ----------
  async function boot() {
    buildGroups(); wire();
    if (/error=access_denied/.test(location.hash)) { history.replaceState(null, "", location.pathname); }
    state.token = readTokenFromUrl() || savedToken();
    if (!state.token) { showGate("Log in to track your progress", "Sign in with the Discord account you use in Daisy's House. We only see your name and avatar, and check that you're in the server."); return; }
    setStatus("Loading crew progress…");
    try {
      const data = await api("load");
      state.me = data.me;
      showApp();
      applyPlayers(data.players, true);
      setStatus("");
      // Refresh the crew strip every minute while the page is open.
      setInterval(async () => {
        if (saving || dirty || document.hidden) return;
        try { const d = await api("load"); applyPlayers(d.players, false); } catch (_) {}
      }, 60000);
    } catch (e) { handleError(e, false); }
  }
  boot();
})();
