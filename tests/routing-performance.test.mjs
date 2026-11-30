import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const routing = source.slice(source.indexOf('async function getFootRoute'), source.indexOf('\nfunction minDistanceToReports'));

test('routing provider waits are bounded to one attempt per provider', () => {
  assert.match(routing, /AbortSignal\.timeout\(7000\)/);
  assert.doesNotMatch(routing, /AbortSignal\.timeout\((?:10000|12000|14000)\)/);
  assert.match(routing, /errors\.join\(' · '\)/);
  assert.match(routing, /https:\/\/valhalla1\.openstreetmap\.de\/route/);
  assert.match(routing, /routing\.openstreetmap\.de\/routed-foot\/route\/v1\/driving/);
  assert.doesNotMatch(source, /setTimeout\(resolve,250\)/);
});

test('quiet routing preserves the shortest route and explains when no reliable quiet detour exists', () => {
  assert.match(source, /if\(chosen===base\)/);
  assert.match(source, /Тихая альтернатива не показала достаточно надёжного преимущества/);
  assert.match(source, /Подходящий тихий обход не найден без существенного изменения пути/);
  assert.match(source, /[Бб]олее спокойный вариант может заметно отличаться от него и потребовать дополнительного времени/);
  assert.match(source, /[Бб]олее спокойный вариант может заметно отличаться от него и быть длиннее/);
  assert.match(source, /quietFallbackWarning\|\|'Доступные данные не подтвердили преимущество тихого варианта/);
});

test('all routing providers retain strict in-region route validation', () => {
  assert.match(routing, /routeInsideKrai\(route\)\?route:null/);
  assert.match(routing, /route\.geometry\.coordinates\.length>=2&&routeInsideKrai\(route\)\?route:null/);
  assert.match(source, /routeInsideKrai\(chosen\)/);
});
