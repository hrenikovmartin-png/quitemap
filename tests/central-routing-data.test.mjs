import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { snapshotCoversRoute } from '../src/data/central-routing-data.mjs';

const start = [38.97908,45.02547], end = [38.98293,45.04169];
test('the bundled snapshot covers the reported route and contains the data used to score it', async () => {
  const file = new URL('../public/data/krasnodar-central-routing.json', import.meta.url);
  const snapshot = JSON.parse(await readFile(file, 'utf8'));
  const kinds = new Set(snapshot.features.map(feature => feature.kind));
  assert.ok(kinds.has('quiet-feature'));
  assert.ok(kinds.has('noise'));
  assert.ok(snapshot.features.some(feature => feature.kind === 'local-walk' && feature.geometry?.length >= 2));
  assert.ok(snapshotCoversRoute(snapshot,[start,end]));
  assert.equal(snapshotCoversRoute(snapshot,[start,[39.1,45.04],end]),false);
  assert.equal(snapshotCoversRoute(snapshot,[start,null,end]),false);
  assert.equal(snapshotCoversRoute({...snapshot,features:[]},[start,end]),false);
});
