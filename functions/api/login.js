// GET /api/login -> send the browser to Discord's login/consent page.
import { cookieHeader } from '../../lib/session.js';

export async function onRequestGet({ request, env }) {
  const origin = new URL(request.url).origin;
  const state = crypto.randomUUID();
  const url = new URL('https://discord.com/oauth2/authorize');
  url.searchParams.set('client_id', env.DISCORD_CLIENT_ID);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', `${origin}/api/callback`);
  url.searchParams.set('scope', 'identify guilds');
  url.searchParams.set('state', state);
  return new Response(null, {
    status: 302,
    headers: { Location: url.toString(), 'Set-Cookie': cookieHeader('oauth_state', state, 600) },
  });
}
