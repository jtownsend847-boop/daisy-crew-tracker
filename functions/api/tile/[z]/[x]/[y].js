// GET /api/tile/{z}/{x}/{y} -> one 256px map tile, rendered by gtadb.org's Static Maps API.
// Tiles never change, so we cache them hard (Cloudflare edge + the visitor's browser).
import { WORLD_SIZE, MIN_X, MAX_Y, MAX_NATIVE_ZOOM } from '../../../../../lib/map.js';

export async function onRequestGet({ request, params, waitUntil }) {
  const z = Number(params.z), x = Number(params.x), y = Number(String(params.y).replace(/\.\w+$/, ''));
  const n = 2 ** z;
  if (![z, x, y].every(Number.isInteger) || z < 0 || z > MAX_NATIVE_ZOOM || x < 0 || y < 0 || x >= n || y >= n) {
    return new Response('Bad tile', { status: 400 });
  }

  const cache = caches.default;
  const cacheKey = new Request(new URL(request.url).toString(), { method: 'GET' });
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  const span = WORLD_SIZE / n;               // metres covered by this tile
  const cx = MIN_X + (x + 0.5) * span;
  const cy = MAX_Y - (y + 0.5) * span;
  const scale = 256 / span;                  // pixels per metre (max 1.0 at zoom 7)
  const upstream = `https://api.gtadb.org/staticmap?gta=6&x=${cx.toFixed(2)}&y=${cy.toFixed(2)}&w=272&h=272&scale=${scale}`;
  // 272px = 8 spare pixels on every side: gtadb draws a lighter edge (a few px wide when
  // zoomed out), and the page shows only the middle 256px (object-fit: none): no seams.

  const res = await fetch(upstream, { headers: { 'User-Agent': 'daisy-crew-tracker (fan crew map; tiles cached)' } });
  // Outside the area gtadb has mapped it answers 400 "out of bounds": that's open sea, so we
  // send "no tile" (cached for a day) and the page's sea-coloured background shows through.
  if (res.status === 400) {
    const none = new Response('No tile here', { status: 404, headers: { 'Cache-Control': 'public, max-age=86400' } });
    waitUntil(cache.put(cacheKey, none.clone()));
    return none;
  }
  if (!res.ok || !(res.headers.get('Content-Type') || '').startsWith('image/')) {
    return new Response('Tile unavailable', { status: 502, headers: { 'Cache-Control': 'no-store', 'X-Upstream-Status': String(res.status), 'X-Upstream-Type': res.headers.get('Content-Type') || '' } });
  }
  const out = new Response(res.body, {
    headers: {
      'Content-Type': res.headers.get('Content-Type'),
      'Cache-Control': 'public, max-age=2592000, immutable',
    },
  });
  waitUntil(cache.put(cacheKey, out.clone()));
  return out;
}
