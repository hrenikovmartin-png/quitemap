import assert from 'node:assert/strict';
import test from 'node:test';
import { snapshotCoversRoute } from '../src/data/central-routing-data.mjs';

const start = [38.97908,45.02547], end = [38.98293,45.04169];
const snapshot = {
  coverage: { south:45.025, west:38.961, north:45.049, east:38.997 },
  features: [{ kind:'local-walk' }]
};
test('the central snapshot covers the reported route only within its reliable area', () => {
  assert.ok(snapshotCoversRoute(snapshot,[start,end]));
  assert.equal(snapshotCoversRoute(snapshot,[start,[39.1,45.04],end]),false);
  assert.equal(snapshotCoversRoute(snapshot,[start,null,end]),false);
  assert.equal(snapshotCoversRoute({...snapshot,features:[]},[start,end]),false);
});
