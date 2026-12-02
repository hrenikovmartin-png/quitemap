import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRoutingResponse, requestWalkingOptions, RouteOptionsError } from '../src/routing/provider-request.mjs';
import { matchesWalkingEndpoints } from '../src/navigation/geometry.mjs';

for (const status of [200, 400, 401, 403, 422, 429, 500, 503]) {
  test('quiet request handles HTTP ' + status, async () => {
    const calls = [];
    const { signal } = new AbortController();
    const request = async (alternatives, actualSignal) => {
      assert.equal(actualSignal, signal);
      calls.push(alternatives);
      checkRoutingResponse(new Response(null, { status: alternatives ? status : 200 }), 'router');
      return 'walking route';
    };
    const outcome = requestWalkingOptions(request, true, signal);
    if ([200, 400, 422].includes(status)) {
      assert.equal(await outcome, 'walking route');
    } else {
      await assert.rejects(outcome, new RegExp(String(status)));
    }
    assert.deepEqual(calls, [400, 422].includes(status) ? [true, false] : [true]);
  });
}

for (const alternatives of [true, false]) {
  test('no valid route, alternatives=' + alternatives, async () => {
    const calls = [];
    const request = async enabled => { calls.push(enabled); throw new RouteOptionsError('no valid route'); };
    await assert.rejects(requestWalkingOptions(request, alternatives, new AbortController().signal), RouteOptionsError);
    assert.deepEqual(calls, alternatives ? [true, false] : [false]);
  });
}

test('cancellation between attempts prevents the plain request', async () => {
  const controller = new AbortController();
  const calls = [];
  const request = async enabled => {
    calls.push(enabled);
    controller.abort();
    throw new RouteOptionsError('unsupported option');
  };
  await assert.rejects(requestWalkingOptions(request, true, controller.signal), { name: 'AbortError' });
  assert.deepEqual(calls, [true]);
});

const start = [38.98, 45.04];
const end = [38.981, 45.04];
for (const [label, line, expected] of [
  ['ordinary short walk', [start, end], true],
  ['small snapping offset', [[38.9801,45.04], [38.9809,45.04]], true],
  ['reversed short walk', [end, start], false],
  ['collapsed endpoints', [start, start], false],
  ['snap too far away', [[38.976,45.04], end], false],
  ['invalid end', [start, [null, 45]], false],
  ['GeoJSON elevations', [[...start, 10], [...end, 9]], true]
]) {
  test(label, () => assert.equal(matchesWalkingEndpoints(line, [start, end]), expected));
}
