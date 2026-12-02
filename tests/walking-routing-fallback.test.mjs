import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const routing = source.slice(source.indexOf('async function getFootRoute('), source.indexOf('function routeNoiseExplanation('));

test('walking routing starts independent HeiGIT, Valhalla and FOSSGIS providers', () => {
  assert.ok(source.includes('api.heigit.org/openrouteservice/v2/directions/foot-walking'));
  assert.ok(source.includes('https://valhalla1.openstreetmap.de/route'));
  assert.ok(source.includes('routing.openstreetmap.de/routed-foot/route/v1/driving'));
  assert.ok(source.includes('const providers=[]'));
  assert.ok(source.includes('addWalkingProvider(async (alternatives,signal)'));
});

test('public routing requests pedestrian graph costing and native alternatives', () => {
  assert.ok(source.includes("costing:'pedestrian'"));
  assert.ok(source.includes("format:'osrm',shape_format:'geojson'"));
  assert.ok(source.includes('alternates:2'));
  assert.ok(source.includes("alternatives?'alternatives=true&'"));
});

test('ordinary routing races providers while quiet routing collects cross-provider alternatives', () => {
  assert.ok(source.includes('Promise.any(tasks)'));
  assert.ok(routing.includes('if(alternatives){'));
  assert.ok(routing.includes('Promise.allSettled(tasks)'));
  assert.ok(routing.includes('alternativesFromProviders'));
  assert.ok(source.includes('8500'));
  assert.ok(source.includes('setTimeout(resolve,1800)'));
  assert.ok(source.includes('const allSettledPromise=Promise.allSettled(tasks)'));
});

test('all provider geometries pass the same strict regional validation', () => {
  assert.ok(source.includes('&&routeInsideKrai(route)'));
  assert.ok(routing.includes('map(toOrsRoute).filter(Boolean)'));
  assert.ok(routing.includes('map(toOsrmRoute).filter(Boolean)'));
  assert.ok(source.includes('Полученный маршрут выходит за пределы области QuietWalk'));
});

test('FOSSGIS and Valhalla are concurrent fallbacks, not a serial last resort', () => {
  assert.ok(source.includes('addWalkingProvider(async (alternatives,signal)'));
  assert.ok(!routing.includes('Fallback route attempt failed'));
  assert.ok(!routing.includes('AbortSignal.timeout(12000)'));
  assert.ok(!routing.includes('AbortSignal.timeout(14000)'));
});
