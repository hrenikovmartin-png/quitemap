import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const routing = source.slice(source.indexOf('async function getFootRoute'), source.indexOf('\nfunction minDistanceToReports'));

test('walking routing uses independent Valhalla pedestrian fallback', () => {
  assert.match(routing, /https:\/\/valhalla1\.openstreetmap\.de\/route/);
  assert.match(routing, /costing:'pedestrian'/);
  assert.match(routing, /format:'osrm',shape_format:'geojson'/);
  assert.match(routing, /X-Client-Id/);
  assert.match(routing, /AbortSignal\.timeout\(7000\)/);
});

test('Valhalla routes pass geometry and exact regional validation', () => {
  assert.match(routing, /route\.geometry\.coordinates\.length>=2&&routeInsideKrai\(route\)\?route:null/);
  assert.match(source, /Полученный маршрут выходит за пределы области QuietWalk/);
});

test('FOSSGIS remains the final walking fallback with a bounded request', () => {
  assert.match(routing, /routing\.openstreetmap\.de\/routed-foot\/route\/v1\/driving/);
  assert.match(routing, /signal:AbortSignal\.timeout\(7000\)/);
  assert.match(routing, /errors\.push\('FOSSGIS: '/);
});
