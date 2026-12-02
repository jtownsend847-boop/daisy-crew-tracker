// GET /api/callback -> Discord sends people back here after they approve the login.
// We swap the one-time code for a token (using the Client Secret, server-side only),
// check they're in Daisy's House, then set our own signed session cookie.
import { getCookie, makeSession, cookieHeader } from '../../lib/session.js';

const back = (origin, error, extraCookies = [], next = '/') => {
  const path = /^\/[A-Za-z0-9._\-\/]*$/.test(next) && !next.startsWith('//') ? next : '/';
  const headers = new Headers({ Location: error ? `${origin}${path}?error=${error}` : `${origin}${path}` });
  headers.append('Set-Cookie', cookieHeader('oauth_state', '', 0));
  headers.append('Set-Cookie', cookieHeader('login_next', '', 0));
  for (const c of extraCookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
};

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const origin = url.origin;
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (url.searchParams.get('error')) return back(origin, 'cancelled');
  if (!code || !state || state !== getCookie(request, 'oauth_state')) return back(origin, 'bad_state');
  if (!env.DISCORD_CLIENT_SECRET) return back(origin, 'not_configured');

  const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${origin}/api/callback`,
    }),
  });
  if (!tokenRes.ok) return back(origin, 'discord_login_failed');
  const { access_token } = await tokenRes.json();
  const auth = { Authorization: `Bearer ${access_token}` };

  const [meRes, guildsRes] = await Promise.all([
    fetch('https://discord.com/api/v10/users/@me', { headers: auth }),
    fetch('https://discord.com/api/v10/users/@me/guilds', { headers: auth }),
  ]);
  if (!meRes.ok || !guildsRes.ok) return back(origin, 'discord_login_failed');
  const me = await meRes.json();
  const guilds = await guildsRes.json();
  if (!Array.isArray(guilds) || !guilds.some(g => g.id === env.GUILD_ID)) return back(origin, 'not_member');

  const avatar = me.avatar
    ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=64`
    : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(me.id) >> 22n) % 6n)}.png`;
  const user = { id: String(me.id), name: String(me.global_name || me.username || 'Crew member').slice(0, 40), avatar };

  // Create the player's row on first login, and keep their name/avatar fresh.
  await env.DB.prepare(
    `INSERT INTO players (id, name, avatar, counts, total, updated_at) VALUES (?1, ?2, ?3, '{}', 0, ?4)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, avatar = excluded.avatar`
  ).bind(user.id, user.name, user.avatar, Date.now()).run();

  return back(origin, null, [await makeSession(env, user)], getCookie(request, 'login_next') || '/');
}
