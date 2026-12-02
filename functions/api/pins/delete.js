// POST /api/pins/delete {id} -> remove a pin (its creator, or a map admin).
import { readSession, json } from '../../../lib/session.js';
import { isAdmin } from '../../../lib/map.js';

export async function onRequestPost({ request, env }) {
  const me = await readSession(request, env);
  if (!me) return json({ ok: false, error: 'not_signed_in' }, 401);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ ok: false, error: 'bad_origin' }, 403);

  let b = {};
  try { b = await request.json(); } catch (_) {}
  const id = Number(b.id);
  const pin = await env.DB.prepare('SELECT created_by FROM pins WHERE id = ?1').bind(id).first();
  if (!pin) return json({ ok: false, error: 'no_such_pin' }, 404);
  if (pin.created_by !== me.id && !isAdmin(env, me.id)) return json({ ok: false, error: 'not_yours' }, 403);

  await env.DB.batch([
    env.DB.prepare('DELETE FROM pin_found WHERE pin_id = ?1').bind(id),
    env.DB.prepare('DELETE FROM pins WHERE id = ?1').bind(id),
  ]);
  return json({ ok: true });
}
