// GET /api/geocode?q=lombank -> place search, via gtadb.org's Geocoding API.
import { readSession, json } from '../../lib/session.js';

export async function onRequestGet({ request, env }) {
  const me = await readSession(request, env);
  if (!me) return json({ ok: false, error: 'not_signed_in' }, 401);
  const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 80);
  if (!q) return json({ ok: true, results: [] });

  const res = await fetch(`https://api.gtadb.org/geocode?gta=6&address=${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': 'daisy-crew-tracker (fan crew map)' },
  });
  if (!res.ok) return json({ ok: false, error: 'search_unavailable' }, 502);
  const data = await res.json().catch(() => ({}));
  const results = (data.results || []).slice(0, 8).map(r => ({
    name: r.formatted_address || r.address_components?.[0]?.long_name || q,
    x: r.geometry?.location?.[0],
    y: r.geometry?.location?.[1],
  })).filter(r => Number.isFinite(r.x) && Number.isFinite(r.y));
  return json({ ok: true, results });
}
