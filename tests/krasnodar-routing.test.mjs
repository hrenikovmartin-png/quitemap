import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createServiceArea } from '../src/navigation/service-area.mjs';
import { chooseQuietWaypoints } from '../src/routing/quiet-waypoints.mjs';
import { buildOverpassRouteQuery } from '../src/data/osm-features.mjs';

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

test('waypoints are a bounded, separated set on real public ways', () => {
  const points = chooseQuietWaypoints(base, [calm, path, closed, footProhibited, cyclingOnly, park], 600, area.contains);
  assert.equal(points.length, 2);
  assert.ok(points.every(x => [calm,path].includes(x.feature) && [45.0365,45.0335].includes(x.point[1])));
});

test('no waypoint is invented when the only mapped places are closed or off route', () => {
  assert.deepEqual(chooseQuietWaypoints(base, [closed, footProhibited, cyclingOnly, park], 600, area.contains), []);
  assert.deepEqual(chooseQuietWaypoints(base, [calm, path], 600, () => false), []);
  assert.deepEqual(chooseQuietWaypoints(base, [calm, path], 10, area.contains), []);
});
