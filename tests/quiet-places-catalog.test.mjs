import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createServiceArea } from '../src/navigation/service-area.mjs';
import { CURATED_QUIET_PLACES } from '../scripts/curated-quiet-places.mjs';

const read = async relative => JSON.parse(await readFile(new URL(relative, import.meta.url), 'utf8'));
const data = await read('../public/data/quiet-places-krd-adygea.json');
const area = createServiceArea(await read('../krasnodar-service-area.geojson'));

test('the offline GeoJSON contains all 30 supplied places without duplicate IDs', () => {
  assert.equal(data.type, 'FeatureCollection');
  assert.ok(Array.isArray(data.features));
  assert.equal(CURATED_QUIET_PLACES.length, 30);
  const places = new Map(data.features.map(feature => [feature.properties.id, feature.properties]));
  assert.equal(places.size, data.features.length);
  for (const curated of CURATED_QUIET_PLACES) assert.deepEqual(places.get(curated.id), curated);
  assert.equal([...places.values()].filter(place => place.curated && place.region === 'adygea').length, 5);
});

test('catalog points and their rounded centers are inside the active service area', () => {
  for (const feature of data.features) {
    const place = feature.properties;
    assert.equal(feature.type, 'Feature');
    assert.equal(feature.geometry.type, 'Point');
    assert.deepEqual(feature.geometry.coordinates, place.center);
    assert.equal(place.center.length, 2);
    assert.ok(place.center.every(value => Number.isFinite(value) && value === Number(value.toFixed(5))));
    assert.ok(area.contains(place.center[1], place.center[0]), place.name);
    assert.ok(['krasnodar', 'adygea'].includes(place.region));
    assert.ok(['park', 'garden', 'forest', 'embankment', 'pedestrian', 'living_street'].includes(place.category));
    assert.equal(typeof place.curated, 'boolean');
    assert.ok(place.name.trim());
  }
});
