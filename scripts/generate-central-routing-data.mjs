import { writeFile } from 'node:fs/promises';
import { buildOverpassRouteQuery, normalizeOSMFeatures } from '../src/data/osm-features.mjs';

// A central Krasnodar pilot. Leave a buffer to cover noise sources near the
// edges of the smaller area where the snapshot may be used for comparisons.
const bounds = { south:45.012, west:38.946, north:45.061, east:39.014 };
const coverage = { south:45.025, west:38.961, north:45.049, east:38.997 };
const box = [bounds.south,bounds.west,bounds.north,bounds.east].join(',');
const query = buildOverpassRouteQuery(bounds,{timeoutSeconds:40})
  .replace(');out geom tags;',`way[highway~"^(residential|unclassified)$"](${box}););out tags geom(${box});`);
const inside = (lat,lon) => lat>=bounds.south && lat<=bounds.north && lon>=bounds.west && lon<=bounds.east;
const round = value => Math.round(value*1e5)/1e5;
const endpoints = ['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter','https://ovp.dresel.systems/api/interpreter'];
let payload;
for (const endpoint of endpoints) {
  try {
    const response = await fetch(endpoint, { method:'POST', body:new URLSearchParams({ data:query }), signal:AbortSignal.timeout(50000) });
    if (!response.ok) throw Error('HTTP '+response.status);
    const data = await response.json();
    if (data.remark || !Array.isArray(data.elements) || !data.elements.length) throw Error('Incomplete Overpass data');
    payload = data;
    break;
  } catch (error) {
    console.warn(new URL(endpoint).hostname + ' ' + error.message);
  }
}
if (!payload) throw Error('Could not generate the central routing snapshot');
const features = normalizeOSMFeatures(payload.elements,inside,{includeLocalWays:true}).map(feature => {
  const { osmId,osmType,lat,lon,geometry,kind,category,label,weight,tags } = feature;
  return { osmId,osmType,lat:round(lat),lon:round(lon),geometry:geometry?.map(point=>point.map(round))??null,kind,category,label,weight,tags };
});
const counts = Object.fromEntries(['quiet-feature','noise','local-walk'].map(kind=>[kind,features.filter(feature=>feature.kind===kind).length]));
if (Object.values(counts).some(count=>count<20)) throw Error('Snapshot does not have enough features');
await writeFile(new URL('../public/data/krasnodar-central-routing.json',import.meta.url),JSON.stringify({
  source:'OpenStreetMap contributors',license:'ODbL 1.0',sourceDate:payload.osm3s?.timestamp_osm_base??null,coverage,features
})+'\n');
console.log(JSON.stringify(counts));
