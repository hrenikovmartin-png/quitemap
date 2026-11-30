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

test('quiet footways retain reserved capacity even in a noise-dense OSM corridor', () => {
  const noisy = Array.from({ length: 90 }, (_, index) => ({
    kind: 'noise', tags: { highway: 'primary' }, geometry: [[38.9, 45 + index * 0.0001], [38.91, 45 + index * 0.0001]]
  }));
  const footway = { kind: 'quiet-feature', category: 'pedestrian-way', geometry: [[38.9, 45.02], [38.905, 45.021], [38.91, 45.02]] };
  const factors = buildValhallaCostFactors([...noisy, footway]);
  assert.equal(factors.length, 70);
  assert.ok(factors.some(item => item.properties.factor < 1));
  assert.ok(factors.some(item => item.properties.factor > 1));
  assert.deepEqual(factors[35].geometry.coordinates, footway.geometry);
});

test('overlong source geometry is skipped rather than distorted away from the routing graph', () => {
  const geometry = Array.from({ length: 500 }, (_, index) => [38.9 + index / 100000, 45 + index / 100000]);
  const factors = buildValhallaCostFactors([
    { kind: 'noise', tags: { highway: 'primary' }, geometry }
  ]);
  assert.deepEqual(factors, []);
});

test('unknown road classes are not assigned arbitrary penalties', () => {
  assert.deepEqual(buildValhallaCostFactors([
    { kind: 'noise', tags: { highway: 'service' }, geometry: [[38.9, 45], [38.91, 45.01]] }
  ]), []);
});


test('routingGeometry takes precedence over display-simplified geometry', () => {
  const raw = [[38.9, 45], [38.905, 45.004], [38.91, 45.01]];
  const display = [[38.9, 45], [38.91, 45.01]];
  const factors = buildValhallaCostFactors([{
    kind: 'quiet-feature', category: 'pedestrian-way',
    geometry: display, routingGeometry: raw
  }]);
  assert.deepEqual(factors[0].geometry.coordinates, raw);
});


test('display geometry is not used for graph matching when raw routing geometry was rejected', () => {
  const factors = buildValhallaCostFactors([{
    kind: 'noise', tags: { highway: 'primary' },
    geometry: [[38.9, 45], [38.91, 45.01]],
    routingGeometry: null
  }]);
  assert.deepEqual(factors, []);
});


test('local residential streets are weakly preferred while major roads remain strongly penalized', () => {
  const factors = buildValhallaCostFactors([
    { kind: 'noise', tags: { highway: 'primary' }, geometry: [[38.9, 45], [38.91, 45.01]] },
    { kind: 'noise', tags: { highway: 'residential' }, geometry: [[38.9, 45.001], [38.91, 45.011]] },
    { kind: 'noise', tags: { highway: 'unclassified' }, geometry: [[38.9, 45.002], [38.91, 45.012]] }
  ]);
  assert.equal(factors[0].properties.factor, 3);
  assert.ok(factors.some(item => item.properties.factor === 0.88));
  assert.ok(factors.some(item => item.properties.factor === 0.92));
});
