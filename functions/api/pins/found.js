// POST /api/pins/found {id, found: true|false}
// Marks a pin found/not found for YOU, and nudges your tracker count for that category by ±1.
import { readSession, json, sanitizeCounts } from '../../../lib/session.js';

export async function onRequestPost({ request, env }) {
  const me = await readSession(request, env);
  if (!me) return json({ ok: false, error: 'not_signed_in' }, 401);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: 'bad_origin' }, 403);

  let b = {};
  try { b = await request.json(); } catch (_) {}
  const id = Number(b.id);
  const found = !!b.found;
  const pin = await env.DB.prepare('SELECT id, category FROM pins WHERE id = ?1').bind(id).first();
  if (!pin) return json({ ok: false, error: 'no_such_pin' }, 404);

  const already = await env.DB.prepare('SELECT 1 AS x FROM pin_found WHERE pin_id = ?1 AND user_id = ?2').bind(id, me.id).first();
  if (found === !!already) return json({ ok: true, changed: false });

  const player = await env.DB.prepare('SELECT counts FROM players WHERE id = ?1').bind(me.id).first();
  let counts = {};
  try { counts = JSON.parse(player?.counts || '{}'); } catch (_) {}
  counts[pin.category] = Math.max(0, (counts[pin.category] || 0) + (found ? 1 : -1));
  counts = sanitizeCounts(counts);
  const total = Object.values(counts).reduce((a, v) => a + v, 0);

  const now = Date.now();
  await env.DB.batch([
    found
      ? env.DB.prepare('INSERT OR IGNORE INTO pin_found (pin_id, user_id, found_at) VALUES (?1, ?2, ?3)').bind(id, me.id, now)
      : env.DB.prepare('DELETE FROM pin_found WHERE pin_id = ?1 AND user_id = ?2').bind(id, me.id),
    env.DB.prepare(
      `INSERT INTO players (id, name, avatar, counts, total, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(id) DO UPDATE SET counts = excluded.counts, total = excluded.total, updated_at = excluded.updated_at`
    ).bind(me.id, me.name, me.avatar, JSON.stringify(counts), total, now),
  ]);
  return json({ ok: true, changed: true, category: pin.category, count: counts[pin.category] || 0 });
}
