// Builds public/places.json: map labels for counties, cities and neighbourhoods.
// gtadb.org has no list of place names, but its reverse geocoder tags every landmark
// with its neighbourhood, city and county. We look up each landmark once and put each
// label at the median position of the landmarks inside that place.
//
// Run from the crew-tracker folder:   node scripts/build-places.mjs
// Re-run whenever gtadb adds more of the map.
import { writeFileSync } from 'node:fs';

const API = 'https://api.gtadb.org';
const HEADERS = { 'User-Agent': 'daisy-crew-tracker (fan crew map; label builder)' };
const CONCURRENCY = 6;

const get = async url => {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { headers: HEADERS }); if (r.ok) return await r.json(); } catch (_) {}
    await new Promise(r => setTimeout(r, 1000 * (i + 1)));
  }
  return null;
};

const { results: landmarks } = await get(`${API}/landmarks?gta=6`);
console.log(`${landmarks.length} landmarks`);

const buckets = { county: new Map(), city: new Map(), area: new Map() };
const add = (kind, name, x, y, parent) => {
  if (!name) return;
  const key = name;
  if (!buckets[kind].has(key)) buckets[kind].set(key, { name, parent, xs: [], ys: [] });
  const b = buckets[kind].get(key); b.xs.push(x); b.ys.push(y);
};

let done = 0, failed = 0, next = 0;
async function worker() {
  while (next < landmarks.length) {
    const lm = landmarks[next++];
    if (!Array.isArray(lm.ig_coordinates)) { done++; continue; }
    const [x, y] = lm.ig_coordinates;
    const data = await get(`${API}/geocode?gta=6&x=${x}&y=${y}`);
    const comps = data?.results?.[0]?.address_components;
    if (!comps) failed++;
    else {
      const of = t => comps.find(c => c.types.includes(t))?.long_name;
      const county = of('administrative_area_level_2'), city = of('locality'), area = of('neighborhood');
      add('county', county, x, y);
      add('city', city, x, y, county);
      if (area && area !== city && area !== 'Unknown') add('area', area, x, y, city || county);
    }
    if (++done % 250 === 0) console.log(`${done}/${landmarks.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

const median = a => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
const out = {};
for (const [kind, map] of Object.entries(buckets)) {
  out[kind === 'county' ? 'counties' : kind === 'city' ? 'cities' : 'areas'] = [...map.values()]
    .map(b => ({ name: b.name, x: Math.round(median(b.xs)), y: Math.round(median(b.ys)), n: b.xs.length }))
    .sort((a, b) => b.n - a.n);
}
out.source = 'gtadb.org geocoding API';
out.built = new Date().toISOString().slice(0, 10);
writeFileSync(new URL('../public/places.json', import.meta.url), JSON.stringify(out));
console.log(`failed lookups: ${failed}`);
console.log(`counties ${out.counties.length}, cities ${out.cities.length}, areas ${out.areas.length}`);
console.log('counties:', out.counties.map(c => `${c.name} (${c.n})`).join(', '));
console.log('cities:', out.cities.map(c => `${c.name} (${c.n})`).join(', '));
