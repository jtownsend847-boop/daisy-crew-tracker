// POST /api/save {counts} -> replace YOUR progress (the session decides whose row).
import { readSession, json, sanitizeCounts, listPlayers } from '../../lib/session.js';

export async function onRequestPost({ request, env }) {
  const me = await readSession(request, env);
  if (!me) return json({ ok: false, error: 'not_signed_in' }, 401);
  // Only accept saves sent from this site.
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: 'bad_origin' }, 403);

  let body = {};
  try { body = await request.json(); } catch (_) {}
  const counts = sanitizeCounts(body.counts);
  const total = Object.values(counts).reduce((a, v) => a + v, 0);
  await env.DB.prepare(
    `INSERT INTO players (id, name, avatar, counts, total, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT(id) DO UPDATE SET counts = excluded.counts, total = excluded.total, updated_at = excluded.updated_at`
  ).bind(me.id, me.name, me.avatar, JSON.stringify(counts), total, Date.now()).run();
  return json({ ok: true, players: await listPlayers(env) });
}
