// GTA Crew Map: gtadb.org map tiles + pins the crew adds themselves (stored in Cloudflare D1).
(() => {
  const { GROUPS, CATS, CAT } = window.CREW_CATEGORIES;
  const $ = id => document.getElementById(id);

  // ---------- map projection (must match lib/map.js) ----------
  // Leaflet LatLng = [y, x] in GTA world metres. Zoom 7 = 1 pixel per metre.
  const WORLD = 32768, MIN_X = -19500, MAX_Y = 17200, A = 256 / WORLD;
  const crs = L.extend({}, L.CRS.Simple, { transformation: new L.Transformation(A, -MIN_X * A, -A, MAX_Y * A) });
  const LAND = [[-9000, -10600], [10600, 4400]];

  // One colour per category group.
  const PALETTE = ["#ff4fa3", "#ffad4d", "#3fe0cf", "#8ab4ff", "#c58bff", "#7ee081", "#ff6b6b", "#ffe066", "#4dd2ff", "#ff9ad5", "#b8f2e6"];
  const GROUP_COLOR = Object.fromEntries(GROUPS.map(([g], i) => [g, PALETTE[i % PALETTE.length]]));
  const colorOf = catId => GROUP_COLOR[CAT[catId]?.group] || "#ffffff";

  const state = { me: null, admin: false, pins: [], found: new Set(), hidden: new Set(), hideFound: false, onlyMine: false, adding: false, lastCat: CATS[0].id };

  function setStatus(text, kind) { const s = $("status"); s.textContent = text || ""; s.className = "status" + (kind ? " " + kind : ""); }

  async function api(path, body) {
    const opts = body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" }
      : { credentials: "same-origin" };
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({ ok: false, error: "bad_response" }));
    if (!data.ok) throw { code: data.error || "unknown" };
    return data;
  }

  // ---------- map ----------
  const map = L.map("map", { crs, minZoom: 1, maxZoom: 9, zoomSnap: 1, zoomDelta: 1, wheelPxPerZoomLevel: 90, preferCanvas: true, attributionControl: true, maxBounds: [[MAX_Y - WORLD, MIN_X], [MAX_Y, MIN_X + WORLD]], maxBoundsViscosity: 0.8 });
  map.attributionControl.setPrefix(false);
  L.tileLayer("/api/tile/{z}/{x}/{y}?v=3", {
    tileSize: 256, minZoom: 1, maxNativeZoom: 7, maxZoom: 9, noWrap: true,
    bounds: [[MAX_Y - WORLD, MIN_X], [MAX_Y, MIN_X + WORLD]],
    attribution: 'Map: <a href="https://gtadb.org" target="_blank" rel="noopener">gtadb.org</a> · Pins: Daisy\'s House crew',
  }).addTo(map);
  map.fitBounds(LAND);

  // Keep the map on whole pixels. If the header ends up e.g. 60.03px tall, every tile row
  // sits 0.03px off and the browser draws a faint seam along the top of each row.
  function snapToPixels() {
    const el = $("map");
    el.style.marginTop = el.style.marginLeft = "0px";
    const r = el.getBoundingClientRect();
    el.style.marginTop = (Math.round(r.top) - r.top) + "px";
    el.style.marginLeft = (Math.round(r.left) - r.left) + "px";
  }
  snapToPixels();
  new ResizeObserver(snapToPixels).observe(document.querySelector("header"));
  window.addEventListener("resize", snapToPixels);
  document.fonts?.ready.then(snapToPixels);

  // Live coordinates in the corner (handy for sharing spots in Discord).
  const Coords = L.Control.extend({ options: { position: "bottomleft" }, onAdd() { const d = L.DomUtil.create("div", "coords"); d.textContent = "x —  y —"; this._d = d; return d; } });
  const coords = new Coords().addTo(map);
  map.on("mousemove", e => { coords._d.textContent = `x ${Math.round(e.latlng.lng)}  y ${Math.round(e.latlng.lat)}`; });

  // ---------- place labels (counties, cities, neighbourhoods) ----------
  // Built by scripts/build-places.mjs from gtadb.org's geocoder. Which ones show depends on zoom.
  map.createPane("labels");
  map.getPane("labels").style.zIndex = 350; // above the map, under the pins
  map.getPane("labels").style.pointerEvents = "none";
  const LABEL_TIERS = [
    { key: "counties", cls: "lbl-county", min: 0, max: 3 },
    { key: "cities", cls: "lbl-city", min: 3, max: 99 },
    { key: "areas", cls: "lbl-area", min: 5, max: 99 },
  ];
  const labelLayers = LABEL_TIERS.map(() => L.layerGroup());
  let showLabels = localStorage.getItem("map.labels") !== "off";
  function syncLabels() {
    const z = map.getZoom();
    LABEL_TIERS.forEach((t, i) => {
      const on = showLabels && z >= t.min && z <= t.max;
      if (on && !map.hasLayer(labelLayers[i])) labelLayers[i].addTo(map);
      if (!on && map.hasLayer(labelLayers[i])) labelLayers[i].remove();
    });
  }
  async function loadLabels() {
    try {
      const places = await (await fetch("/places.json")).json();
      LABEL_TIERS.forEach((t, i) => {
        for (const p of places[t.key] || []) {
          const span = document.createElement("span"); span.textContent = p.name;
          L.marker([p.y, p.x], {
            pane: "labels", interactive: false, keyboard: false,
            icon: L.divIcon({ className: "place-label " + t.cls, html: span.outerHTML, iconSize: null }),
          }).addTo(labelLayers[i]);
        }
      });
      syncLabels();
    } catch (_) { /* labels are a nice-to-have */ }
  }
  map.on("zoomend", syncLabels);

  const pinLayer = L.layerGroup().addTo(map);
  const markers = new Map(); // pin id -> marker

  // ---------- sidebar: categories ----------
  function buildCategoryList() {
    const host = $("catList"); host.textContent = "";
    for (const [g, items] of GROUPS) {
      const det = document.createElement("details"); det.className = "group"; det.dataset.group = g;
      const sum = document.createElement("summary");
      const gbox = document.createElement("input"); gbox.type = "checkbox"; gbox.checked = true; gbox.className = "gbox"; gbox.setAttribute("aria-label", "Show " + g);
      const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = GROUP_COLOR[g];
      const name = document.createElement("span"); name.textContent = g;
      const n = document.createElement("span"); n.className = "n";
      sum.append(gbox, dot, name, n);
      const cats = document.createElement("div"); cats.className = "cats";
      for (const [nm] of items) {
        const c = CATS.find(x => x.name === nm && x.group === g);
        const lab = document.createElement("label"); lab.dataset.cat = c.id;
        const box = document.createElement("input"); box.type = "checkbox"; box.checked = true; box.className = "cbox";
        const t = document.createElement("span"); t.textContent = c.name;
        const cn = document.createElement("span"); cn.className = "n";
        lab.append(box, t, cn); cats.append(lab);
      }
      det.append(sum, cats); host.append(det);
    }
    host.addEventListener("click", e => { if (e.target.matches(".gbox")) e.stopPropagation(); });
    host.addEventListener("change", e => {
      if (e.target.matches(".gbox")) {
        const g = e.target.closest("details").dataset.group;
        for (const c of CATS) if (c.group === g) e.target.checked ? state.hidden.delete(c.id) : state.hidden.add(c.id);
      } else if (e.target.matches(".cbox")) {
        const id = e.target.closest("label").dataset.cat;
        e.target.checked ? state.hidden.delete(id) : state.hidden.add(id);
      }
      renderPins();
    });
  }

  function syncCategoryList() {
    const counts = {};
    for (const p of state.pins) counts[p.category] = (counts[p.category] || 0) + 1;
    for (const det of document.querySelectorAll("#catList details")) {
      let gn = 0, shown = 0, all = 0;
      for (const lab of det.querySelectorAll("label")) {
        const id = lab.dataset.cat, k = counts[id] || 0; gn += k; all++;
        lab.querySelector(".n").textContent = k ? String(k) : "";
        lab.classList.toggle("empty", !k);
        const on = !state.hidden.has(id); lab.querySelector("input").checked = on; if (on) shown++;
      }
      det.querySelector("summary .n").textContent = gn ? `${gn} pin${gn === 1 ? "" : "s"}` : "";
      const gbox = det.querySelector(".gbox");
      gbox.checked = shown > 0; gbox.indeterminate = shown > 0 && shown < all;
    }
  }

  // ---------- pins ----------
  const visible = p => !state.hidden.has(p.category) && !(state.hideFound && state.found.has(p.id)) && !(state.onlyMine && p.by !== state.me?.id);

  function renderPins() {
    pinLayer.clearLayers(); markers.clear();
    let shown = 0;
    for (const p of state.pins) {
      if (!visible(p)) continue;
      const done = state.found.has(p.id);
      const m = L.circleMarker([p.y, p.x], {
        radius: 7, color: "#120d1f", weight: 2, fillColor: colorOf(p.category), fillOpacity: done ? 0.3 : 1, opacity: done ? 0.5 : 1,
      });
      m.bindTooltip(CAT[p.category]?.name || p.category, { direction: "top", offset: [0, -6] });
      m.bindPopup(() => pinPopup(p), { minWidth: 230 });
      m.addTo(pinLayer); markers.set(p.id, m); shown++;
    }
    const mine = state.pins.filter(p => p.by === state.me?.id).length;
    const foundN = state.pins.filter(p => state.found.has(p.id)).length;
    const s = $("stats"); s.textContent = "";
    const b = (t) => { const e = document.createElement("b"); e.textContent = t; return e; };
    s.append(b(String(state.pins.length)), " pins from the crew · ", b(String(mine)), " added by you · ", b(String(foundN)), " found by you");
    if (shown !== state.pins.length) s.append(` · ${shown} showing`);
    syncCategoryList();
  }

  const fmtDate = ms => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

  function pinPopup(p) {
    const c = CAT[p.category];
    const el = document.createElement("div"); el.className = "pop";
    const h = document.createElement("h3"); h.textContent = c?.name || p.category;
    const g = document.createElement("div"); g.className = "grp"; g.textContent = c?.group || "";
    el.append(h, g);
    if (p.note) { const n = document.createElement("p"); n.className = "note"; n.textContent = p.note; el.append(n); }
    const meta = document.createElement("div"); meta.className = "meta";
    meta.textContent = `Added by ${p.byName || "someone"} · ${fmtDate(p.created)} · found by ${p.foundCount || 0}`;
    el.append(meta);
    const row = document.createElement("div"); row.className = "row";
    const done = state.found.has(p.id);
    const fb = document.createElement("button"); fb.type = "button"; fb.className = done ? "" : "primary";
    fb.textContent = done ? "Mark not found" : "✓ I found this";
    fb.addEventListener("click", () => toggleFound(p, !done));
    const share = document.createElement("button"); share.type = "button"; share.textContent = "Copy link";
    share.addEventListener("click", async () => {
      const url = `${location.origin}/map#pin=${p.id}`;
      try { await navigator.clipboard.writeText(url); share.textContent = "Copied"; } catch (_) { prompt("Copy this link:", url); }
    });
    row.append(fb, share);
    if (p.by === state.me?.id || state.admin) {
      const del = document.createElement("button"); del.type = "button"; del.className = "danger"; del.textContent = "Delete";
      del.addEventListener("click", () => deletePin(p));
      row.append(del);
    }
    el.append(row);
    return el;
  }

  async function toggleFound(p, found) {
    map.closePopup();
    // Optimistic: update now, roll back if the save fails.
    found ? state.found.add(p.id) : state.found.delete(p.id);
    p.foundCount = Math.max(0, (p.foundCount || 0) + (found ? 1 : -1));
    renderPins();
    try {
      await api("/api/pins/found", { id: p.id, found });
      setStatus(found ? `Nice. Added 1 to your ${CAT[p.category]?.name || ""} count on the tracker.` : "Unmarked. Your tracker count went down by 1.", "ok");
    } catch (e) {
      found ? state.found.delete(p.id) : state.found.add(p.id);
      p.foundCount = Math.max(0, (p.foundCount || 0) + (found ? -1 : 1));
      renderPins(); handleError(e, "Couldn't save that. Try again.");
    }
  }

  async function deletePin(p) {
    if (!confirm(`Delete this ${CAT[p.category]?.name || ""} pin for everyone?`)) return;
    map.closePopup();
    try {
      await api("/api/pins/delete", { id: p.id });
      state.pins = state.pins.filter(x => x.id !== p.id); state.found.delete(p.id);
      renderPins(); setStatus("Pin deleted.", "ok");
    } catch (e) { handleError(e, "Couldn't delete that pin."); }
  }

  // ---------- adding pins ----------
  function setAdding(on) {
    state.adding = on;
    document.body.classList.toggle("adding", on);
    $("addBtn").classList.toggle("on", on);
    $("addBtn").textContent = on ? "Done adding" : "＋ Add a pin";
    $("addHint").hidden = !on;
    if (!on) map.closePopup();
  }

  function newPinForm(latlng) {
    const el = document.createElement("form"); el.className = "pop";
    const h = document.createElement("h3"); h.textContent = "New pin";
    const meta = document.createElement("div"); meta.className = "meta"; meta.textContent = `x ${Math.round(latlng.lng)}  y ${Math.round(latlng.lat)}`;
    const l1 = document.createElement("label"); l1.textContent = "What's here?";
    const sel = document.createElement("select"); sel.required = true;
    for (const [g, items] of GROUPS) {
      const og = document.createElement("optgroup"); og.label = g;
      for (const [nm] of items) {
        const c = CATS.find(x => x.name === nm && x.group === g);
        const o = document.createElement("option"); o.value = c.id; o.textContent = c.name; if (c.id === state.lastCat) o.selected = true;
        og.append(o);
      }
      sel.append(og);
    }
    l1.append(sel);
    const l2 = document.createElement("label"); l2.textContent = "Note (optional)";
    const note = document.createElement("input"); note.type = "text"; note.maxLength = 200; note.placeholder = "e.g. on the roof, climb the ladder at the back";
    l2.append(note);
    const row = document.createElement("div"); row.className = "row";
    const save = document.createElement("button"); save.type = "submit"; save.className = "primary"; save.textContent = "Save pin";
    const cancel = document.createElement("button"); cancel.type = "button"; cancel.textContent = "Cancel";
    cancel.addEventListener("click", () => map.closePopup());
    row.append(save, cancel);
    el.append(h, meta, l1, l2, row);
    el.addEventListener("submit", async ev => {
      ev.preventDefault();
      save.disabled = true; save.textContent = "Saving…";
      const body = { category: sel.value, x: Math.round(latlng.lng * 10) / 10, y: Math.round(latlng.lat * 10) / 10, note: note.value.trim() };
      try {
        const data = await api("/api/pins", body);
        state.lastCat = body.category;
        state.pins.push(data.pin);
        state.hidden.delete(body.category);
        map.closePopup(); renderPins();
        setStatus(`Pinned a ${CAT[body.category]?.name}. Keep clicking to add more, or click "Done adding".`, "ok");
      } catch (e) {
        save.disabled = false; save.textContent = "Save pin";
        handleError(e, e.code === "too_many_pins" ? "You've hit the pin limit." : e.code === "off_map" ? "That spot is off the map." : "Couldn't save the pin. Try again.");
      }
    });
    L.DomEvent.disableClickPropagation(el);
    return el;
  }

  map.on("click", e => {
    if (!state.adding || !state.me) return;
    L.popup({ minWidth: 250 }).setLatLng(e.latlng).setContent(newPinForm(e.latlng)).openOn(map);
  });

  // ---------- place search (gtadb geocoding) ----------
  let searchTimer = null, searchMarker = null;
  function placeSearch(q) {
    clearTimeout(searchTimer);
    const box = $("placeResults");
    if (q.trim().length < 2) { box.hidden = true; return; }
    searchTimer = setTimeout(async () => {
      try {
        const data = await api("/api/geocode?q=" + encodeURIComponent(q.trim()));
        box.textContent = "";
        if (!data.results.length) { const b = document.createElement("button"); b.type = "button"; b.disabled = true; b.textContent = "No places found"; box.append(b); }
        for (const r of data.results) {
          const b = document.createElement("button"); b.type = "button"; b.textContent = r.name;
          b.addEventListener("click", () => {
            box.hidden = true;
            if (searchMarker) searchMarker.remove();
            searchMarker = L.circleMarker([r.y, r.x], { radius: 10, color: "#3fe0cf", weight: 3, fill: false }).addTo(map).bindTooltip(r.name, { permanent: true, direction: "top", offset: [0, -10] });
            map.setView([r.y, r.x], 6);
          });
          box.append(b);
        }
        box.hidden = false;
      } catch (e) { handleError(e, "Place search isn't working right now."); }
    }, 300);
  }

  // ---------- gate / errors ----------
  function showGate(title, text, button = "Log in with Discord") {
    $("gate").hidden = false;
    $("gateTitle").textContent = title; $("gateText").textContent = text;
    $("loginBtn").textContent = button; $("loginBtn").hidden = !button;
  }
  function handleError(e, msg) {
    if (e?.code === "not_signed_in") { showGate("Log in to see the crew map", "Sign in with the Discord account you use in Daisy's House."); return; }
    setStatus(msg, "err");
  }

  function focusPinFromHash() {
    const m = /pin=(\d+)/.exec(location.hash); if (!m) return;
    const p = state.pins.find(x => x.id === Number(m[1])); if (!p) return;
    state.hidden.delete(p.category); state.hideFound = false; state.onlyMine = false;
    $("hideFound").checked = false; $("onlyMine").checked = false;
    renderPins();
    map.setView([p.y, p.x], 6);
    markers.get(p.id)?.openPopup();
  }

  // ---------- boot ----------
  async function boot() {
    buildCategoryList();
    loadLabels();
    $("showLabels").checked = showLabels;
    $("showLabels").addEventListener("change", e => { showLabels = e.target.checked; localStorage.setItem("map.labels", showLabels ? "on" : "off"); syncLabels(); });
    $("addBtn").addEventListener("click", () => setAdding(!state.adding));
    $("hideFound").addEventListener("change", e => { state.hideFound = e.target.checked; renderPins(); });
    $("onlyMine").addEventListener("change", e => { state.onlyMine = e.target.checked; renderPins(); });
    $("showAll").addEventListener("click", () => { state.hidden.clear(); renderPins(); });
    $("hideAll").addEventListener("click", () => { CATS.forEach(c => state.hidden.add(c.id)); renderPins(); });
    $("placeSearch").addEventListener("input", e => placeSearch(e.target.value));
    $("placeSearch").addEventListener("keydown", e => { if (e.key === "Escape") $("placeResults").hidden = true; });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && state.adding) setAdding(false); });
    window.addEventListener("hashchange", focusPinFromHash);

    const err = new URLSearchParams(location.search).get("error");
    if (err) {
      history.replaceState(null, "", location.pathname + location.hash);
      const msgs = {
        not_member: ["This map is for Daisy's House", "Your Discord account isn't in the Daisy's House server. Join the server, then log in again.", "Try again"],
        cancelled: ["Login cancelled", "No problem. Log in with Discord whenever you're ready."],
      };
      const [t, x, b] = msgs[err] || ["Login didn't work", "Something went wrong talking to Discord. Try logging in again."];
      showGate(t, x, b);
      return;
    }

    setStatus("Loading pins…");
    try {
      const data = await api("/api/pins");
      state.me = data.me; state.admin = !!data.admin;
      state.pins = data.pins || []; state.found = new Set(data.found || []);
      $("meChip").hidden = false; $("meName").textContent = state.me.name;
      if (/^https:\/\//.test(state.me.avatar || "")) $("meAvatar").src = state.me.avatar;
      renderPins();
      setStatus(state.pins.length ? "" : "No pins yet. Click \"Add a pin\" and drop the first one.");
      focusPinFromHash();
    } catch (e) { handleError(e, "Couldn't load the pins. Refresh to try again."); }
  }
  boot();
})();
