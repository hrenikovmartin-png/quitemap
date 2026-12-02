import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createServiceArea } from '../src/navigation/service-area.mjs';
import { chooseQuietCorridors, followsQuietCorridor, passesWaypointWithoutBacktrack } from '../src/routing/quiet-corridors.mjs';
import { buildOverpassRouteQuery, normalizeOSMFeatures, splitOSMFeatures } from '../src/data/osm-features.mjs';

const area = createServiceArea(JSON.parse(await readFile(new URL('../krasnodar-service-area.geojson', import.meta.url), 'utf8')));
for (const [name, lat, lon, inside] of [
  ['Краснодар', 45.04, 38.976, true],
  ['Елизаветинская', 45.048, 38.795, true],
  ['Динская', 45.216, 39.229, true],
  ['Старокорсунская', 45.051, 39.322, true],
  ['Яблоновский', 44.983, 38.979, true],
  ['Энем', 44.926, 38.908, true],
  ['Тахтамукай', 44.919, 39.003, true],
  ['Майкоп', 44.609, 40.1, false],
  ['Сочи', 43.59, 39.72, false],
  ['точка в углу прямоугольника, за контуром', 45.22, 38.76, false]
]) {
  test('coverage: ' + name, () => assert.equal(area.contains(lat, lon), inside));
}

test('a walking line may cross the Kuban within the service area', () => {
  assert.ok(area.containsLine([[38.976, 45.011], [38.979, 44.983]]));
  assert.equal(area.containsLine([[38.976, 45.011], [38.76, 45.22], [38.979, 44.983]]), false);
});

test('inside endpoints do not excuse an excursion across a concave boundary', () => {
  const ring = [[0,0],[4,0],[4,4],[3,4],[3,1],[1,1],[1,4],[0,4],[0,0]];
  const concave = createServiceArea({ geometry: { type: 'Polygon', coordinates: [ring] } });
  assert.ok(concave.contains(3, 0.5) && concave.contains(3, 3.5));
  assert.equal(concave.containsLine([[0.5, 3], [3.5, 3]]), false);
});

test('Overpass follows turns in the actual route geometry', () => {
  const query = buildOverpassRouteQuery(area.bounds, { endpoints: [[38.94,45.04], [38.96,45.05], [38.99,45.04]] });
  assert.ok(query.includes('(around:1200,45.04,38.94,45.05,38.96,45.04,38.99)'));
});

const base = [[38.96,45.035],[38.995,45.035]];
const way = (geometry, tags = {}) => ({ osmType: 'way', kind: 'quiet-feature', tags: { highway: 'living_street', ...tags }, geometry });
const calm = way([[38.969,45.0365],[38.982,45.0365]]);
const path = way([[38.979,45.0335],[38.988,45.0335]], { highway: 'footway' });
const closed = way([[38.97,45.0366],[38.985,45.0366]], { access: 'private' });
const footProhibited = way(path.geometry, { foot: 'no' });
const cyclingOnly = way(path.geometry, { highway: 'cycleway' });
const park = way(calm.geometry, { highway: undefined, leisure: 'park' });

test('corridors are a bounded, separated set of traversable segments', () => {
  const corridors = chooseQuietCorridors(base, [calm, path, closed, footProhibited, cyclingOnly, park], 600, area.contains);
  assert.equal(corridors.length, 2);
  for (const { feature, entry, exit } of corridors) {
    assert.ok([calm,path].includes(feature));
    assert.equal(entry[1], exit[1]);
    assert.ok(exit[0] - entry[0] > 0.001);
  }
});

test('closed, incompatible or over-budget ways are excluded', () => {
  assert.deepEqual(chooseQuietCorridors(base, [closed, footProhibited, cyclingOnly, park], 600, area.contains), []);
  assert.deepEqual(chooseQuietCorridors(base, [calm, path], 600, () => false), []);
  assert.deepEqual(chooseQuietCorridors(base, [calm, path], 10, area.contains), []);
  const wrongWay = way(calm.geometry, { 'oneway:foot': '-1' });
  assert.deepEqual(chooseQuietCorridors(base, [wrongWay], 600, area.contains), []);
  assert.ok(chooseQuietCorridors([...base].reverse(), [wrongWay], 600, area.contains).length);
});

test('an unnamed residential road may supply a corridor but gives no quietness bonus', () => {
  const query = buildOverpassRouteQuery(area.bounds, { endpoints: base, includeLocalWays: true });
  assert.ok(query.includes('way[highway~"^(residential|unclassified)$"]'));
  assert.ok(query.includes('(around:380,'));
  const elements = [{type:'way',id:10,tags:{highway:'residential'},geometry:calm.geometry.map(([lon,lat])=>({lon,lat}))}];
  assert.deepEqual(normalizeOSMFeatures(elements,area.contains),[]);
  const features = normalizeOSMFeatures(elements,area.contains,{ includeLocalWays:true });
  assert.equal(features[0].kind,'local-walk');
  assert.deepEqual(splitOSMFeatures(features),{ quietFeatures:[],noiseFeatures:[] });
  assert.ok(chooseQuietCorridors(base,features,600,area.contains).length);
});

test('a provider must follow the mapped segment from the entry towards the exit', () => {
  const corridor = { path: [[38.97,45.035],[38.972,45.036],[38.974,45.035]] };
  const [entry,middle,exit] = corridor.path;
  assert.ok(followsQuietCorridor([base[0],entry,middle,exit,base[1]],corridor));
  assert.equal(followsQuietCorridor([base[0],entry,exit,base[1]],corridor),false);
  assert.equal(followsQuietCorridor([base[0],exit,middle,entry,base[1]],corridor),false);
  assert.equal(followsQuietCorridor([base[0],entry,middle,entry,exit,base[1]],corridor),false);
});

test('single point fallback accepts a through walk and rejects an out-and-back stop', () => {
  const waypoint = [38.98,45.036];
  const junction = [38.98,45.035];
  assert.ok(passesWaypointWithoutBacktrack([base[0],waypoint,base[1]],waypoint));
  assert.equal(passesWaypointWithoutBacktrack([base[0],junction,waypoint,junction,base[1]],waypoint),false);
  assert.equal(passesWaypointWithoutBacktrack(base,waypoint),false);
});
