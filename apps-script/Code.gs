/**
 * GTA Crew Tracker backend (Google Apps Script, bound to the crew's Google Sheet).
 *
 * The website sends a Discord access token with every request. This script asks
 * Discord who that is and whether they're in Daisy's House, then reads or saves
 * ONLY that person's row. Nobody can change someone else's progress.
 *
 * Setup: Extensions > Apps Script in the Sheet, paste this file, then
 * Deploy > New deployment > Web app > Execute as: Me > Who has access: Anyone.
 */

const GUILD_ID = '1346736934323617883'; // Daisy's House
const PROGRESS_SHEET = 'Progress';
const SUMMARY_SHEET = 'Summary';
const HEADERS = ['discord_id', 'name', 'avatar_url', 'updated_at', 'total_found', 'counts_json'];

function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (_) {}
  return respond(handle(req));
}

// Opening the /exec URL in a browser just confirms the script is live.
function doGet() {
  return respond({ ok: true, service: 'gta-crew-tracker' });
}

function handle(req) {
  try {
    const user = verifyDiscord(req.token);
    if (!user) return { ok: false, error: 'not_signed_in' };
    if (!user.member) return { ok: false, error: 'not_member' };

    const sheet = progressSheet();
    if (req.action === 'save') {
      const counts = sanitizeCounts(req.counts);
      const lock = LockService.getScriptLock();
      lock.waitLock(15000);
      try {
        upsertPlayer(sheet, user, counts);
        rebuildSummary(sheet);
      } finally {
        lock.releaseLock();
      }
    } else if (req.action !== 'load') {
      return { ok: false, error: 'unknown_action' };
    }
    return { ok: true, me: { id: user.id, name: user.name, avatar: user.avatar }, players: readPlayers(sheet) };
  } catch (err) {
    console.error(err);
    return { ok: false, error: 'server', message: String(err && err.message || err) };
  }
}

/** Ask Discord who owns this token and whether they're in the server. Cached for 10 minutes. */
function verifyDiscord(token) {
  if (!token || typeof token !== 'string' || token.length > 200) return null;
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  const headers = { Authorization: 'Bearer ' + token };
  const meRes = UrlFetchApp.fetch('https://discord.com/api/v10/users/@me', { headers, muteHttpExceptions: true });
  if (meRes.getResponseCode() === 429) throw new Error('Discord is rate limiting; try again in a minute');
  if (meRes.getResponseCode() !== 200) return null;
  const me = JSON.parse(meRes.getContentText());

  const gRes = UrlFetchApp.fetch('https://discord.com/api/v10/users/@me/guilds', { headers, muteHttpExceptions: true });
  if (gRes.getResponseCode() === 429) throw new Error('Discord is rate limiting; try again in a minute');
  if (gRes.getResponseCode() !== 200) return null;
  const guilds = JSON.parse(gRes.getContentText());
  const member = Array.isArray(guilds) && guilds.some(g => g.id === GUILD_ID);

  const avatar = me.avatar
    ? 'https://cdn.discordapp.com/avatars/' + me.id + '/' + me.avatar + '.png?size=64'
    : 'https://cdn.discordapp.com/embed/avatars/' + (Number(BigInt(me.id) >> 22n) % 6) + '.png';
  const user = { id: String(me.id), name: String(me.global_name || me.username || 'Crew member').slice(0, 40), avatar, member };
  cache.put(key, JSON.stringify(user), 600);
  return user;
}

function sanitizeCounts(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  let n = 0;
  for (const k of Object.keys(raw)) {
    if (n >= 300) break;
    if (!/^[a-z0-9-]{1,60}$/.test(k)) continue;
    const v = Math.floor(Number(raw[k]));
    if (v > 0 && v <= 10000) { out[k] = v; n++; }
  }
  return out;
}

function progressSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(PROGRESS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(PROGRESS_SHEET);
    sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A:A').setNumberFormat('@'); // Discord ids are too long for numbers; keep them as text
  }
  return sh;
}

function readPlayers(sh) {
  const last = sh.getLastRow();
  if (last < 2) return [];
  const rows = sh.getRange(2, 1, last - 1, HEADERS.length).getValues();
  return rows.filter(r => r[0]).map(r => {
    let counts = {};
    try { counts = JSON.parse(r[5] || '{}'); } catch (_) {}
    return { id: String(r[0]), name: String(r[1]), avatar: String(r[2]), updated: r[3] ? new Date(r[3]).toISOString() : null, counts };
  });
}

function upsertPlayer(sh, user, counts) {
  const total = Object.keys(counts).reduce((a, k) => a + counts[k], 0);
  const row = [user.id, user.name, user.avatar, new Date(), total, JSON.stringify(counts)];
  const last = sh.getLastRow();
  if (last >= 2) {
    // Discord ids are long numbers; read them as text so they match exactly.
    const ids = sh.getRange(2, 1, last - 1, 1).getDisplayValues().map(r => r[0]);
    const i = ids.indexOf(user.id);
    if (i !== -1) { sh.getRange(i + 2, 1, 1, HEADERS.length).setValues([row]); return; }
  }
  sh.appendRow(row);
}

/** A human-friendly grid: one row per category, one column per player. */
function rebuildSummary(progress) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SUMMARY_SHEET);
  if (!sh) sh = ss.insertSheet(SUMMARY_SHEET);
  const players = readPlayers(progress);
  const keys = {};
  players.forEach(p => Object.keys(p.counts).forEach(k => { keys[k] = true; }));
  const cats = Object.keys(keys).sort();
  const pretty = k => k.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  const header = ['Category'].concat(players.map(p => p.name));
  const body = cats.map(k => [pretty(k)].concat(players.map(p => p.counts[k] || 0)));
  const totals = ['TOTAL FOUND'].concat(players.map(p => Object.keys(p.counts).reduce((a, k) => a + p.counts[k], 0)));
  sh.clearContents();
  const data = [header, totals].concat(body);
  sh.getRange(1, 1, data.length, header.length).setValues(data);
  sh.getRange(1, 1, 2, header.length).setFontWeight('bold');
  sh.setFrozenRows(2);
  sh.setFrozenColumns(1);
}

function respond(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
