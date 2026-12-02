// GET /api/state -> who you are + everyone's progress.
import { readSession, json, listPlayers } from '../../lib/session.js';

export async function onRequestGet({ request, env }) {
  const me = await readSession(request, env);
  if (!me) return json({ ok: false, error: 'not_signed_in' }, 401);
  return json({ ok: true, me: { id: me.id, name: me.name, avatar: me.avatar }, players: await listPlayers(env) });
}
