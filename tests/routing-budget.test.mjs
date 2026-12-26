import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
function load(name, deps) {
  const start = html.indexOf('async function '+name+'(');
  assert.ok(start >= 0);
  return runInNewContext('('+html.slice(start, html.indexOf('\n}',start)+2)+')', {
    AbortController, DOMException, URLSearchParams, URL, setTimeout, clearTimeout, ...deps
  });
}

test('street retry respects remaining time even if a provider is slow', async () => {
  let now = 0;
  const attempts = [];
  const find = load('findStreetDetours', {
    Date: {now:()=>now}, reports:[], autoReports:[], traceQuietRoute(){}, setStatus(){},
    chooseQuietCorridors:()=>[{},{}], inKrasnodarKrai:()=>true,
    async getFootRoute(coords,{timeout}) {
      attempts.push(timeout);
      await Promise.resolve();
      now = 3400;
      throw Error('unavailable');
    }
  });
  const run = deadline=>find([],[],{provider:'Valhalla'},[],100,[],new AbortController().signal,deadline);
  await run(3900);
  assert.deepEqual(attempts,[3500,3500]);
  now=0;
  attempts.length=0;
  await run(4400);
  assert.deepEqual(attempts,[3500,3500,1000]);
  attempts.length=0;
  await run(3500);
  assert.equal(attempts.length,0);
});

test('an empty mirror cannot beat a useful response for a route', async () => {
  let calls=0;
  const request = load('requestOverpass', {
    async fetch() {
      const elements = ++calls===2 ? [{id:1}] : [];
      return {ok:true,json:async()=>({elements})};
    }
  });
  assert.equal((await request('query',1000,new AbortController().signal)).elements[0].id,1);
});

test('cancelling the route stops every pending Overpass request', async () => {
  const signals=[];
  const request=load('requestOverpass',{
    fetch(url,{signal}) {
      signals.push(signal);
      return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)));
    }
  });
  const controller=new AbortController();
  const result=request('query',8000,controller.signal);
  controller.abort();
  assert.ok(signals.length>1 && signals.every(s=>s.aborted));
  await assert.rejects(result);
});

test('unusable data is never cached and cannot block the next search', async () => {
  let writes=0, calls=0;
  const context=load('loadRouteContext',{
    KRAI_BOUNDS:{south:44,west:38,north:46,east:40},
    simplifyNoiseGeometry:line=>line, store:{get:()=>null,set:()=>writes++},
    buildOverpassRouteQuery:()=>'', inKrasnodarKrai:()=>true,
    requestOverpass:async()=>({elements:[{kind:++calls===1?'local-walk':'noise'}]}),
    normalizeOSMFeatures:x=>x, prioritizeRouteFeatures:(_,x)=>x, splitRouteContext:x=>x
  });
  const run=()=>context([[38.97,45.03],[38.98,45.04]],new AbortController().signal);
  await run();
  assert.equal(writes,0);
  await run();
  assert.equal(writes,1);
});
