// Shared helpers for the Pages Functions: signed session cookies and JSON responses.

const COOKIE = 'crew_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const enc = new TextEncoder();
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

export function cookieHeader(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

/** Create a signed cookie value holding the Discord user. */
export async function makeSession(env, user) {
  if (!env.SESSION_SECRET) throw new Error('SESSION_SECRET is not set');
  const payload = b64url(enc.encode(JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + MAX_AGE })));
  const sig = b64url(await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET), enc.encode(payload)));
  return cookieHeader(COOKIE, `${payload}.${sig}`, MAX_AGE);
}

/** Return the signed-in user, or null if there's no valid session. */
export async function readSession(request, env) {
  const raw = getCookie(request, COOKIE);
  if (!raw || !env.SESSION_SECRET) return null;
  const [payload, sig] = raw.split('.');
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(env.SESSION_SECRET), fromB64url(sig), enc.encode(payload));
    if (!ok) return null;
    const user = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (!user.exp || user.exp < Date.now() / 1000) return null;
    return user;
  } catch (_) {
    return null;
  }
}

export const clearSession = () => cookieHeader(COOKIE, '', 0);

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}

/** Keep only well-formed category counts. */
export function sanitizeCounts(raw) {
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

export async function listPlayers(env) {
  const { results } = await env.DB.prepare('SELECT id, name, avatar, counts, updated_at FROM players ORDER BY total DESC').all();
  return results.map(r => {
    let counts = {};
    try { counts = JSON.parse(r.counts || '{}'); } catch (_) {}
    return { id: r.id, name: r.name, avatar: r.avatar, counts, updated: r.updated_at };
  });
}
