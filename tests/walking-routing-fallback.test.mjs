import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const routing = source.slice(source.indexOf('async function getFootRoute('), source.indexOf('function minDistanceToReports('));

test('walking routing starts independent HeiGIT, Valhalla and FOSSGIS providers', () => {
  assert.match(source, /api\\.heigit\\.org\\/openrouteservice\\/v2\\/directions\\/foot-walking/);
  assert.match(source, /https:\\/\\/valhalla1\\.openstreetmap\\.de\\/route/);
  assert.match(source, /routing\\.openstreetmap\\.de\\/routed-foot\\/route\\/v1\\/driving/);
  assert.match(source, /const providers=\\[\\]/);
  assert.match(source, /providers\\.push\\(async signal/);
});

test('public routing requests pedestrian graph costing and native alternatives', () => {
  assert.match(source, /costing:'pedestrian'/);
  assert.match(source, /format:'osrm',shape_format:'geojson'/);
  assert.match(source, /alternates:2/);
  assert.match(source, /alternatives\\?'alternatives=true&'/);
});

test('ordinary routing races providers while quiet routing collects cross-provider alternatives', () => {
  assert.match(source, /new AbortController\\(\\)/);
  assert.match(source, /Promise\\.any\\(tasks\\)/);
  assert.match(routing, /if\\(alternatives\\)\\{[\\s\\S]*?Promise\\.allSettled\\(tasks\\)/);
  assert.match(routing, /alternativesFromProviders/);
  assert.match(source, /setTimeout\\(\\(\\)=>controllers\\[index\\]\\.abort/);
  assert.match(source, /8500/);
  assert.match(source, /controller\\.abort\\(\\)/);
});

test('all provider geometries pass the same strict regional validation', () => {
  assert.match(source, /routeInsideKrai\\(route\\)\\?route:null/);
  assert.match(routing, /map\\(toOrsRoute\\)\\.filter\\(Boolean\\)/);
  assert.match(routing, /map\\(toOsrmRoute\\)\\.filter\\(Boolean\\)/);
  assert.match(source, /Полученный маршрут выходит за пределы области QuietWalk/);
});

test('FOSSGIS and Valhalla are concurrent fallbacks, not a serial last resort', () => {
  assert.match(source, /providers\\.push\\(async signal/);
  assert.doesNotMatch(routing, /Fallback route attempt failed/);
  assert.doesNotMatch(routing, /AbortSignal\\.timeout\\(12000\\)|AbortSignal\\.timeout\\(14000\\)/);
});