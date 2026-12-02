// POST /api/logout -> forget the session cookie.
import { json, clearSession } from '../../lib/session.js';

export async function onRequestPost() {
  return json({ ok: true }, 200, { 'Set-Cookie': clearSession() });
}
