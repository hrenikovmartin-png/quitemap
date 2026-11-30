import test from 'node:test';
import assert from 'node:assert/strict';
import { buildValhallaCostFactors } from '../src/routing/valhalla-cost-factors.mjs';

test('major mapped roads are penalized while pedestrian paths are preferred', () => {
  const factors = buildValhallaCostFactors([
    { kind: 'noise', tags: { highway: 'primary' }, geometry: [[38.9, 45], [38.91, 45.01]] },
    { kind: 'quiet-feature', category: 'pedestrian-way', geometry: [[38.9, 45], [38.905, 45.005], [38.91, 45.01]] }
  ]);
  assert.equal(factors.length, 2);
  assert.equal(factors[0].properties.factor, 3);
  assert.ok(factors[1].properties.factor < 1);
  assert.ok(factors.every(item => item.type === 'Feature' && item.geometry.type === 'LineString'));
});

test('green polygons, point-only features and invalid geometries are not edge-matched', () => {
  const factors = buildValhallaCostFactors([
    { kind: 'quiet-feature', category: 'green-space', geometry: [[38.9, 45], [38.91, 45.01]] },
    { kind: 'noise', tags: { highway: 'primary' }, lat: 45, lon: 39 },
    { kind: 'noise', tags: { highway: 'primary' }, geometry: [[NaN, 45], [38.9, 45]] }
  ]);
  assert.deepEqual(factors, []);
});

test('cost factors are bounded and route geometry is simplified without losing endpoints', () => {
  const geometry = Array.from({ length: 500 }, (_, index) => [38.9 + index / 100000, 45 + index / 100000]);
  const factors = buildValhallaCostFactors(Array.from({ length: 90 }, () => ({
    kind: 'noise', tags: { highway: 'primary' }, geometry
  })));
  assert.equal(factors.length, 70);
  assert.equal(factors[0].geometry.coordinates.length, 80);
  assert.deepEqual(factors[0].geometry.coordinates[0], geometry[0]);
  assert.deepEqual(factors[0].geometry.coordinates.at(-1), geometry.at(-1));
});

test('unknown road classes are not assigned arbitrary penalties', () => {
  assert.deepEqual(buildValhallaCostFactors([
    { kind: 'noise', tags: { highway: 'service' }, geometry: [[38.9, 45], [38.91, 45.01]] }
  ]), []);
});
