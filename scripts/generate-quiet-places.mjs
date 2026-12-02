import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { createServiceArea, pointInRing } from '../src/navigation/service-area.mjs';
import { CURATED_QUIET_PLACES } from './curated-quiet-places.mjs';

const root = new URL('../', import.meta.url);
const area = createServiceArea(JSON.parse(await readFile(new URL('krasnodar-service-area.geojson', root))));
const encoded = await readFile(new URL('krasnodar-krai.geojson.gz.b64', root), 'utf8');
const historical = JSON.parse(gunzipSync(Buffer.from(encoded, 'base64')));
const holes = historical.features.flatMap(({ geometry }) =>
  (geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates]).flatMap(polygon => polygon.slice(1))
).filter(ring => pointInRing(39.1, 44.92, ring) || pointInRing(40.1, 44.61, ring));
if (!holes.length) throw Error('Не найдена граница Адыгеи в локальном контуре');
const bbox = '(44.9200,38.7800,45.1800,39.2500)';
const selectors = [
  'nwr[leisure~"^(park|garden|nature_reserve)$"]', 'nwr[landuse=forest]', 'nwr[natural=wood]',
  'nwr[highway~"^(pedestrian|footway|living_street)$"][name]', 'nwr[waterway=riverbank]', 'nwr[natural=water]'
];
const query = '[out:json][timeout:35];(' + selectors.map(selector => selector + bbox + ';').join('') + ');out center;';
const mirrors = ['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter','https://ovp.dresel.systems/api/interpreter'];
let payload;
let lastError;
const offline = process.argv.includes('--curated-only');
if (!offline) {
  for (const url of mirrors) {
    try {
      const response = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(45000) });
      if (!response.ok) throw Error('HTTP ' + response.status);
      const result = await response.json();
      if (!Array.isArray(result.elements) || !result.elements.length || result.remark) throw Error('Неполный ответ Overpass');
      payload = result;
      break;
    } catch (error) { lastError = error; }
  }
  if (!payload) throw Error('Overpass недоступен. Существующий каталог сохранён.', { cause: lastError });
}
const normalizedName = name => name.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const features = [];
const names = new Map();
function add(properties, deduplicate = true) {
  const [lon,lat] = properties.center;
  if (!area.contains(lat,lon)) return;
  const key = properties.region + ':' + normalizedName(properties.name);
  const centers = names.get(key) ?? [];
  if (deduplicate && centers.some(([x,y]) => Math.hypot((x-lon)*0.71,y-lat) < 0.002)) return;
  centers.push(properties.center);
  names.set(key, centers);
  features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: properties.center }, properties });
}
for (const place of CURATED_QUIET_PLACES) {
  if (!area.contains(place.center[1], place.center[0])) throw Error('Место вне зоны: ' + place.name);
  add(place);
}
for (const element of payload?.elements ?? []) {
  const tags = element.tags ?? {};
  const { lon, lat } = element.center ?? element;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || ['private','no'].includes(tags.access) ||
      ['private','no'].includes(tags.foot)) continue;
  const category = tags.highway === 'living_street' ? 'living_street' : tags.highway ? 'pedestrian' :
    tags.leisure === 'garden' ? 'garden' : tags.landuse === 'forest' || tags.natural === 'wood' ? 'forest' :
    tags.natural === 'water' || tags.waterway === 'riverbank' ? 'embankment' : 'park';
  const mappedName = tags.name?.trim();
  const name = mappedName || ({ park:'Парк или сквер', garden:'Сад', forest:'Лесной участок', embankment:'Водоём или берег' })[category];
  if (!name) continue;
  const center = [lon, lat].map(value => Number(value.toFixed(5)));
  const region = holes.some(ring => pointInRing(lon,lat,ring)) ? 'adygea' : 'krasnodar';
  add({ id: element.type + '-' + element.id, name, region, category, center, curated: false }, Boolean(mappedName));
}
await writeFile(new URL('public/data/quiet-places-krd-adygea.json', root),
  '{"type":"FeatureCollection","features":[\n' + features.map(feature => JSON.stringify(feature)).join(',\n') + '\n]}\n');
console.log('Каталог сохранён: ' + features.length + ' мест');
