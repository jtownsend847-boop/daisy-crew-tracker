// GET  /api/pins           -> every crew pin, who added it, and which ones YOU have found
// POST /api/pins {category, x, y, note} -> add a pin
import { readSession, json } from '../../../lib/session.js';
import { inWorld, isAdmin } from '../../../lib/map.js';

const MAX_PINS_PER_PERSON = 3000;

export async function onRequestGet({ request, env }) {
  const me = await readSession(request, env);
  if (!me) return json({ ok: false, error: 'not_signed_in' }, 401);
  const [pins, found] = await Promise.all([
    env.DB.prepare(
      `SELECT p.id, p.category, p.x, p.y, p.note, p.created_by AS by, p.created_at AS created, pl.name AS byName,
              (SELECT COUNT(*) FROM pin_found f WHERE f.pin_id = p.id) AS foundCount
       FROM pins p LEFT JOIN players pl ON pl.id = p.created_by`
    ).all(),
    env.DB.prepare('SELECT pin_id FROM pin_found WHERE user_id = ?1').bind(me.id).all(),
  ]);
  return json({
    ok: true,
    me: { id: me.id, name: me.name, avatar: me.avatar },
    admin: isAdmin(env, me.id),
    pins: pins.results,
    found: found.results.map(r => r.pin_id),
  });
}

export async function onRequestPost({ request, env }) {
  const me = await readSession(request, env);
  if (!me) return json({ ok: false, error: 'not_signed_in' }, 401);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: 'bad_origin' }, 403);

  let b = {};
  try { b = await request.json(); } catch (_) {}
  const category = String(b.category || '');
  const x = Number(b.x), y = Number(b.y);
  const note = String(b.note || '').trim().slice(0, 200);
  if (!/^[a-z0-9-]{1,60}$/.test(category)) return json({ ok: false, error: 'bad_category' }, 400);
  if (!inWorld(x, y)) return json({ ok: false, error: 'off_map' }, 400);

  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM pins WHERE created_by = ?1').bind(me.id).first();
  if (n >= MAX_PINS_PER_PERSON) return json({ ok: false, error: 'too_many_pins' }, 429);

  const now = Date.now();
  const row = await env.DB.prepare(
    'INSERT INTO pins (category, x, y, note, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id'
  ).bind(category, Math.round(x * 10) / 10, Math.round(y * 10) / 10, note, me.id, now).first();
  return json({
    ok: true,
    pin: { id: row.id, category, x, y, note, by: me.id, byName: me.name, created: now, foundCount: 0 },
  });
}
