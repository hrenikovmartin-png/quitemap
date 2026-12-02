import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', process.argv.includes('--dist') ? 'dist' : '.');
const mime = { '.html': 'text/html; charset=utf-8', '.b64': 'text/plain; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
  const target = path.resolve(root, '.' + pathname);
  if (!target.startsWith(root + path.sep) && target !== path.join(root, 'index.html')) {
    res.writeHead(403).end('Forbidden'); return;
  }
  fs.readFile(target, (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'content-type': mime[path.extname(target)] || 'application/octet-stream' });
    res.end(data);
  });
});

let browser;
const errors = [];
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(4173, '127.0.0.1', resolve);
  });
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', error => errors.push('pageerror: ' + error.message));
  let nativeAlternativesRequested = false;
  let plainOrsRequestCount = 0;
  let delayNextOrsRequest = false;
  let delayedOrsRequestStarted = false;
  let nextOrsDelayMs = 900;
  let forceOrsFailure = false;
  let forceValhallaFailure = false;
  let forceFossgisFailure = false;
  let offerSimilarRoute = false;
  let returnReversedRoute = false;
  let streetScenario = false;
  let streetRequests = 0;
  let skipQuietSegment = false;
  let offerWaypointFallback = false;
  await page.route('https://valhalla1.openstreetmap.de/**', route =>
    route.fulfill({ status: 503, json: { error: 'unavailable' } }));
  for (const host of ['maps.mail.ru','overpass.private.coffee']) {
    await page.route('https://' + host + '/**', route => route.fulfill({ status: 503, body: '' }));
  }
  let rejectAlternativesFor = '';
  let optionAttempts = [];
  async function rejectOptions(route, provider, alternatives) {
    if (provider !== rejectAlternativesFor) return false;
    optionAttempts.push(Boolean(alternatives));
    if (!alternatives) return false;
    await route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { code: 'InvalidOptions' } });
    return true;
  }
  await page.addInitScript(async () => {
    let gpsWatchCount = 0;
    window.gpsCallbacks = [];
    Object.defineProperty(navigator.geolocation, 'watchPosition', {
      value: (success, failure) => {
        window.gpsCallbacks.push({ success, failure });
        return ++gpsWatchCount;
      }
    });
    Object.defineProperty(navigator.geolocation, 'clearWatch', {
      value: id => { window.clearedGpsWatch = id; }
    });
    const legacy = await caches.open('quietwalk-shell-v2');
    await legacy.put(new Request(new URL('legacy-cache-probe', location.href)), new Response('stale'));
    localStorage.setItem('qwmax_orsKey', JSON.stringify('quietwalk-browser-test-key-not-real'));
    localStorage.setItem('qwmax_reports', JSON.stringify([{ id: 9001, lat: 45.03, lon: 38.99, reason: 'Тестовая шумная дорога', created: new Date().toISOString() }]));
  });
  let cartoFailures = 0;
  await page.route('https://basemaps.cartocdn.com/**', async route => {
    if (new URL(route.request().url()).searchParams.get('key') === 'quietwalk-carto-test-key') cartoFailures++;
    await route.abort('failed');
  });
  let primaryTileFailures = 0;
  let fallbackTileRequests = 0;
  await page.route('https://tile.openstreetmap.org/**', async route => {
    primaryTileFailures++;
    await route.abort('failed');
  });
  await page.route('https://tile.openstreetmap.de/**', async route => {
    fallbackTileRequests++;
    const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l7sAAAAASUVORK5CYII=', 'base64');
    await route.fulfill({ status: 200, contentType: 'image/png', body: pixel });
  });
  await page.route('https://nominatim.openstreetmap.org/search?**', async route => {
    const q = new URL(route.request().url()).searchParams.get('q') || '';
    const start = q.includes('TEST_START');
    const adygeaStart = q.includes('TEST_ADYGEA_START');
    const adygeaEnd = q.includes('TEST_ADYGEA_END');
    const item = adygeaStart
      ? { lat: '44.978', lon: '38.968', display_name: 'TEST_ADYGEA_START, Адыгея, Россия' }
      : adygeaEnd
        ? { lat: '44.983', lon: '38.979', display_name: 'TEST_ADYGEA_END, Адыгея, Россия' }
        : start
          ? { lat: '45.035', lon: streetScenario ? '38.973' : '38.975', display_name: 'TEST_START, Краснодар, Россия' }
          : { lat: '45.045', lon: streetScenario ? '38.983' : '38.985', display_name: 'TEST_END, Краснодар, Россия' };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([item]) });
  });
  await page.route('https://api.heigit.org/openrouteservice/**', async route => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'authorization, content-type, accept'
      } });
      return;
    }
    if (forceOrsFailure) {
      await route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: 'mock ORS unavailable' }) });
      return;
    }
    const body = JSON.parse(route.request().postData() || '{}');
    if (await rejectOptions(route, 'HeiGIT', body.alternative_routes)) return;
    if (delayNextOrsRequest) {
      delayNextOrsRequest = false;
      delayedOrsRequestStarted = true;
      await new Promise(resolve => setTimeout(resolve, nextOrsDelayMs));
    }
    if (body.alternative_routes) nativeAlternativesRequested = true;
    else plainOrsRequestCount++;
    const coords = body.coordinates || [];
    const start = coords[0], end = coords[coords.length - 1];
    const base = { type: 'Feature', geometry: { type: 'LineString', coordinates: [start, end] }, properties: { summary: { distance: 1500, duration: 1000 }, segments: [] } };
    const mid = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + 0.0024];
    const alternative = { type: 'Feature', geometry: { type: 'LineString', coordinates: [start, mid, end] }, properties: { summary: { distance: 1570, duration: 1050 }, segments: [] } };
    const waypoint = { type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: { summary: { distance: 1650, duration: 1100 }, segments: [] } };
    const features = coords.length > 2 ? [waypoint] : body.alternative_routes ? [base, alternative] : [base];
    await route.fulfill({ status: 200, contentType: 'application/geo+json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ type: 'FeatureCollection', features }) });
  });
  const response = await page.goto('http://127.0.0.1:4173/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
  if (!response?.ok()) throw new Error('index.html did not load successfully');

  try {
    await page.waitForFunction(() => {
      const status = document.getElementById('mapStatus')?.textContent || '';
      return status.includes('Область QuietWalk: Краснодар и окрестности') ||
        status.includes('Не удалось загрузить границу области QuietWalk') ||
        status.includes('Граница области QuietWalk не загружена');
    }, { timeout: 45000 });
  } catch (error) {
    throw new Error('Boundary startup timed out. Browser diagnostics: ' + errors.join(' | ') + ' · ' + error.message);
  }

  const result = await page.evaluate(async () => {
    const swReady = await Promise.race([navigator.serviceWorker?.ready.then(registration => !!registration.active).catch(() => false) ?? Promise.resolve(false), new Promise(resolve => setTimeout(() => resolve(false), 20000))]);
    const manifestResponse = await fetch('manifest.webmanifest');
    const manifest = manifestResponse.ok ? await manifestResponse.json() : null;
    const shellCacheName = (await caches.keys()).filter(key => key.startsWith('quietwalk-shell-')).sort().at(-1);
    const shellCache = shellCacheName ? await caches.open(shellCacheName).catch(() => null) : null;
    const cachedBoundary = !!(shellCache && await shellCache.match(new URL('krasnodar-service-area.geojson', document.baseURI).href));
    const status = document.getElementById('mapStatus')?.textContent || '';
    const boundaryResponse = await fetch('krasnodar-service-area.geojson', { cache: 'no-store' });
    const feature = await boundaryResponse.json();
    return {
      status,
      serviceWorkerReady: swReady,
      manifestLoaded: !!manifest && manifest.short_name === 'QuietWalk',
      offlineBoundaryCached: cachedBoundary,
      legacyCacheRemoved: !(await caches.keys()).some(key => ['quietwalk-shell-v2', 'quietwalk-shell-v3'].includes(key)),
      leafletLoaded: !!window.L,
      mapCreated: !!document.querySelector('#map.leaflet-container'),
      boundaryHttpOk: boundaryResponse.ok,
      boundaryPolygon: feature.geometry.type === 'Polygon' && !!document.querySelector('path.qw-service-area'),
      quietButton: !!document.getElementById('quietBtn'),
      fastButton: !!document.getElementById('fastBtn'),
      startNavigationButton: !!document.getElementById('startNavBtn'),
      stopNavigationButton: !!document.getElementById('stopNavBtn'),
      routeHistoryTab: !!document.querySelector('[data-tab="history"]'),
      gpxImportButton: !!document.getElementById('importGpxBtn')
    };
  });

  for (const key of ['serviceWorkerReady', 'manifestLoaded', 'offlineBoundaryCached', 'legacyCacheRemoved', 'leafletLoaded', 'mapCreated', 'boundaryHttpOk', 'boundaryPolygon', 'quietButton', 'fastButton', 'startNavigationButton', 'stopNavigationButton', 'routeHistoryTab', 'gpxImportButton']) {
    if (!result[key]) throw new Error('Browser check failed: ' + key);
  }
  // Toast is transient and may disappear while the service-worker/cache checks above run.
  // Assert the durable network outcome instead of waiting for a short-lived UI message.
  const tileFallbackDeadline = Date.now() + 20000;
  while ((primaryTileFailures < 4 || fallbackTileRequests < 1) && Date.now() < tileFallbackDeadline) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (primaryTileFailures < 4 || fallbackTileRequests < 1) {
    throw new Error('Basemap fallback was not activated after primary tile failures: ' + JSON.stringify({ primaryTileFailures, fallbackTileRequests }));
  }
  console.log('PASS: basemap switches to the OSM.de fallback when primary OSM tiles fail.');
  const fallbackBeforeCarto = fallbackTileRequests;
  await page.locator('#cartoKeyInput').fill('quietwalk-carto-test-key');
  await page.locator('#saveCartoKeyBtn').evaluate(button => button.click());
  if (!(await page.locator('body').evaluate(body => body.classList.contains('dark')))) {
    await page.locator('#themeBtn').evaluate(button => button.click());
  }
  const cartoDeadline = Date.now() + 12000;
  while ((cartoFailures < 4 || fallbackTileRequests <= fallbackBeforeCarto) && Date.now() < cartoDeadline) {
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (cartoFailures < 4 || fallbackTileRequests <= fallbackBeforeCarto) {
    throw new Error('Configured CARTO was not attempted or did not fall back to OSM.');
  }
  await page.locator('#clearCartoKeyBtn').evaluate(button => button.click());
  console.log('PASS: configured CARTO requests carry the key and fall back after tile failures.');
  if (!result.status.includes('Область QuietWalk: Краснодар и окрестности')) {
    throw new Error('The application did not accept the Krasnodar Krai boundary: ' + result.status);
  }
  await page.locator('#catalogRegion').selectOption('adygea');
  await page.locator('#catalogSearch').fill('козет');
  const place = page.locator('#listArea .item').filter({ hasText: 'Козет' });
  await place.getByRole('button', { name: 'Показать' }).click();
  await page.getByRole('button', { name: 'Поставить финиш' }).click();
  await page.locator('#catalogRegion').selectOption('krasnodar');
  await page.locator('#catalogSearch').fill('чистяковская');
  await page.locator('#listArea .item').filter({ hasText: 'Чистяковская' }).getByRole('button', { name: 'Показать' }).click();
  await page.locator('.leaflet-popup-content').filter({ hasText: 'Чистяковская роща' })
    .getByRole('button', { name: 'Поставить старт' }).click();
  if (!(await page.locator('#startLabel').textContent()).includes('45.05680') ||
      !(await page.locator('#endLabel').textContent()).includes('44.99200')) {
    throw new Error('The local catalog did not assign the selected endpoints');
  }
  await page.click('#resetBtn');
  await page.locator('#catalogRegion').selectOption('');
  await page.locator('#catalogSearch').fill('');
  console.log('PASS: offline catalog filters and assigns both endpoints, including finish first.');
  // Mock Overpass only after the initial boundary/shell checks; startup place loading
  // is intentionally left untouched so this integration test cannot mask boundary state.
  await page.route('https://routing.openstreetmap.de/routed-foot/**', async route => {
    if (forceFossgisFailure) {
      await route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Error', message: 'mock FOSSGIS unavailable' }) });
      return;
    }
    const url = new URL(route.request().url());
    if (await rejectOptions(route, 'FOSSGIS', url.searchParams.has('alternatives'))) return;
    const path = url.pathname.split('/driving/')[1] || '';
    const coords = path.split(';').map(pair => pair.split(',').map(Number));
    const start = coords[0], end = coords[coords.length - 1];
    if (coords.length === 4) {
      streetRequests++;
      const way = skipQuietSegment
        ? [coords[0], coords[1], [coords[1][0], coords[1][1] + 0.001], [coords[2][0], coords[2][1] + 0.001], coords[2], coords[3]]
        : coords;
      await route.fulfill({ json: { code: 'Ok', routes: [
        { distance: 1640, duration: 1100, geometry: { type: 'LineString', coordinates: way }, legs: [] }
      ] } });
      return;
    }
    if (coords.length === 3 && offerWaypointFallback) {
      await route.fulfill({ json: { code: 'Ok', routes: [
        { distance: 1640, duration: 1100, geometry: { type: 'LineString', coordinates: coords }, legs: [] }
      ] } });
      return;
    }
    const base = { distance: 1500, duration: 1000, geometry: { type: 'LineString', coordinates: returnReversedRoute ? [end, start] : [start, end] }, legs: [] };
    const mid = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + (offerSimilarRoute ? 0.0001 : 0.0024)];
    const alternative = { distance: 1570, duration: 1050, geometry: { type: 'LineString', coordinates: [start, mid, end] }, legs: [] };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: !streetScenario && url.searchParams.get('alternatives') === 'true' ? [base, alternative] : [base] }) });
  });
  let corridorRequests = 0;
  let incompleteOverpassResponses = 0;
  await page.route('https://ovp.dresel.systems/api/interpreter', async route => {
    const query = new URLSearchParams(route.request().postData() || '').get('data') || '';
    if (query.includes('(around:1200,')) incompleteOverpassResponses++;
    await route.fulfill({ json: { elements: [], remark: 'runtime error: Query timed out' } });
  });
  await page.route('https://overpass-api.de/api/interpreter', async route => {
    const query = new URLSearchParams(route.request().postData() || '').get('data') || '';
    if (!query.includes('(around:1200,')) return route.fulfill({ json: { elements: [] } });
    corridorRequests++;
    await new Promise(resolve => setTimeout(resolve, 120));
    const elements = [{
      type: 'way', id: 9002, tags: { highway: 'primary' },
      geometry: streetScenario
        ? [{ lat: 45.038, lon: 38.976 }, { lat: 45.042, lon: 38.980 }]
        : [{ lat: 45.0398, lon: 38.9798 }, { lat: 45.0402, lon: 38.9802 }]
    }];
    if (streetScenario) elements.push(
      { type: 'way', id: 9003, tags: { highway: 'living_street', name: 'Тестовый тихий переулок' },
        geometry: [{ lat: 45.0414, lon: 38.9774 }, { lat: 45.043, lon: 38.979 }] },
      { type: 'way', id: 9004, tags: { highway: 'footway', name: 'Тестовый тихий переулок' },
        geometry: [{ lat: 45.036, lon: 38.977 }, { lat: 45.038, lon: 38.979 }] }
    );
    await route.fulfill({ json: { elements } });
  });
  async function selectTestPoints() {
    await page.click('#resetBtn');
    for (const point of ['TEST_START', 'TEST_END']) {
      await page.fill('#searchInput', point);
      await page.click('#searchBtn');
      await page.waitForFunction(value => document.querySelector('.leaflet-popup-content')?.textContent.includes(value),
        point, { timeout: 10000 });
      await page.evaluate(() => window.qwUseSearch());
    }
  }
  await page.fill('#searchInput', 'TEST_START');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.fill('#searchInput', 'TEST_END');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  const selectedPoints = await page.evaluate(() => ({
    start: document.getElementById('startLabel')?.textContent || '',
    end: document.getElementById('endLabel')?.textContent || ''
  }));
  if (selectedPoints.start === selectedPoints.end) throw new Error('Route integration test selected the same point twice: ' + JSON.stringify(selectedPoints));
  await page.click('#quietBtn');
  try {
    await page.waitForFunction(() => {
      const title = document.getElementById('routeTitle')?.textContent || '';
      const status = document.getElementById('mapStatus')?.textContent || '';
      const toast = document.getElementById('toast')?.textContent || '';
      return title.includes('Тихий маршрут') || status.includes('Не удалось построить маршрут') || toast.includes('Не удалось построить пеший маршрут');
    }, { timeout: 30000 });
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      title: document.getElementById('routeTitle')?.textContent || '',
      status: document.getElementById('mapStatus')?.textContent || '',
      toast: document.getElementById('toast')?.textContent || '',
      start: document.getElementById('startLabel')?.textContent || '',
      end: document.getElementById('endLabel')?.textContent || ''
    }));
    throw new Error('Quiet route generation timed out: ' + JSON.stringify(diagnostic) + ' · ' + errors.join(' | '));
  }
  if (!nativeAlternativesRequested) throw new Error('Quiet route did not request native ORS alternatives');
  const routedResult = await page.evaluate(() => ({
    title: document.getElementById('routeTitle')?.textContent || '',
    status: document.getElementById('mapStatus')?.textContent || '',
    distance: document.getElementById('distance')?.textContent || '',
    description: document.getElementById('routeDesc')?.textContent || '',
    toast: document.getElementById('toast')?.textContent || ''
  }));
  if (!routedResult.title.includes('Тихий маршрут') || !routedResult.distance || !routedResult.status.includes('построен')) {
    throw new Error('Quiet route integration check failed: ' + JSON.stringify(routedResult) + ' · ' + errors.join(' | '));
  }
  if (!incompleteOverpassResponses || !corridorRequests || !routedResult.description.includes('источников шума')) {
    if (!routedResult.description.includes('источников шума')) {
      throw new Error('The complete Overpass mirror did not supply the route evidence: ' + JSON.stringify(routedResult));
    }
  }
  if (!incompleteOverpassResponses || !corridorRequests) throw new Error('The browser did not exercise both corridor mirrors.');
  console.log('PASS: an incomplete Overpass response is skipped and mapped road geometry selects the quiet alternative.');

  // Regression: a normal walking route must also call ORS. Previously the
  // request-attempt array was empty when alternatives and avoid-polygons were off.
  await page.click('#fastBtn');
  await page.waitForFunction(() => (document.getElementById('mapStatus')?.textContent || '').includes('Пеший маршрут построен'), { timeout: 15000 });
  if (plainOrsRequestCount < 1) throw new Error('Regular walking route skipped ORS and did not send a plain request.');
  console.log('PASS: regular walking route sends a plain ORS request.');
  
  // Regression: a late provider response must not redraw a route after reset.
  delayNextOrsRequest = true;
  delayedOrsRequestStarted = false;
  await page.click('#fastBtn');
  const delayedRequestDeadline = Date.now() + 5000;
  while (!delayedOrsRequestStarted && Date.now() < delayedRequestDeadline) {
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  if (!delayedOrsRequestStarted) throw new Error('The delayed ORS request did not start.');
  await page.click('#resetBtn');
  await page.waitForTimeout(1100);
  const afterLateResponse = await page.evaluate(() => ({
    routeCardDisplay: document.getElementById('routeCard')?.style.display || '',
    status: document.getElementById('mapStatus')?.textContent || '',
    fastDisabled: !!document.getElementById('fastBtn')?.disabled,
    quietDisabled: !!document.getElementById('quietBtn')?.disabled
  }));
  if (afterLateResponse.routeCardDisplay !== 'none' || !afterLateResponse.status.includes('Карта готова к прогулке') || afterLateResponse.fastDisabled || afterLateResponse.quietDisabled) {
    throw new Error('A stale route response changed the UI after reset: ' + JSON.stringify(afterLateResponse));
  }
  console.log('PASS: late ORS response cannot restore a route after reset.');


  forceOrsFailure = true;
  forceFossgisFailure = true;
  await page.route('https://valhalla1.openstreetmap.de/route?**', async route => {
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type, accept, x-client-id' } });
      return;
    }
    if (forceValhallaFailure) {
      await route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: 'mock Valhalla unavailable' }) });
      return;
    }
    const body = JSON.parse(new URL(route.request().url()).searchParams.get('json'));
    if (body.costing !== 'pedestrian') throw new Error('Valhalla request lost the pedestrian profile');
    if (await rejectOptions(route, 'Valhalla', body.alternates)) return;
    const coords = body.locations || [];
    const start = [coords[0].lon, coords[0].lat], end = [coords[coords.length - 1].lon, coords[coords.length - 1].lat];
    const routeData = { distance: 1500, duration: 1000, geometry: { type: 'LineString', coordinates: [start, end] }, legs: [] };
    const mid = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2 + 0.0024];
    const alternative = { distance: 1570, duration: 1050, geometry: { type: 'LineString', coordinates: [start, mid, end] }, legs: [] };
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: body.alternates ? [routeData, alternative] : [routeData] }) });
  });
  await page.click('#resetBtn');
  await page.fill('#searchInput', 'TEST_START');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.fill('#searchInput', 'TEST_END');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());

  // A slow HeiGIT foot-walking response must not block a healthy pedestrian fallback.
  forceOrsFailure = false;
  nextOrsDelayMs = 2200;
  delayNextOrsRequest = true;
  const parallelStart = Date.now();
  await page.click('#fastBtn');
  await page.waitForFunction(() => (document.getElementById('mapStatus')?.textContent || '').includes('Пеший маршрут построен'), { timeout: 1800 });
  const parallelElapsed = Date.now() - parallelStart;
  if (parallelElapsed >= 1800) throw new Error('Pedestrian fallback waited for slow HeiGIT: ' + parallelElapsed + 'ms');
  console.log('PASS: a public pedestrian provider completes the route while HeiGIT is slow (' + parallelElapsed + 'ms).');
  await page.click('#resetBtn');
  forceOrsFailure = true;

  await page.fill('#searchInput', 'TEST_START');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.fill('#searchInput', 'TEST_END');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.click('#quietBtn');
  await page.waitForFunction(() => {
    const status = document.getElementById('mapStatus')?.textContent || '';
    const toast = document.getElementById('toast')?.textContent || '';
    return status.includes('Тихий маршрут построен') || status.includes('Не удалось построить маршрут') || toast.includes('Не удалось построить пеший маршрут');
  }, { timeout: 30000 });
  const fallbackResult = await page.evaluate(() => ({
    title: document.getElementById('routeTitle')?.textContent || '',
    status: document.getElementById('mapStatus')?.textContent || '',
    distance: document.getElementById('distance')?.textContent || '',
    toast: document.getElementById('toast')?.textContent || ''
  }));
  if (!fallbackResult.title.includes('Тихий маршрут') || !fallbackResult.status.includes('построен') || !fallbackResult.distance) {
    throw new Error('Quiet route Valhalla fallback check failed: ' + JSON.stringify(fallbackResult));
  }
  console.log('PASS: quiet route is built through Valhalla when ORS is unavailable.');

  forceValhallaFailure = true;
  forceFossgisFailure = false;
  await page.click('#resetBtn');
  await page.fill('#searchInput', 'TEST_START');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.fill('#searchInput', 'TEST_END');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Краснодар'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.click('#quietBtn');
  await page.waitForFunction(() => {
    const status = document.getElementById('mapStatus')?.textContent || '';
    const toast = document.getElementById('toast')?.textContent || '';
    return status.includes('Тихий маршрут построен') || status.includes('Не удалось построить маршрут') || toast.includes('Не удалось построить пеший маршрут');
  }, { timeout: 30000 });
  const fossgisResult = await page.evaluate(() => ({
    title: document.getElementById('routeTitle')?.textContent || '',
    status: document.getElementById('mapStatus')?.textContent || '',
    distance: document.getElementById('distance')?.textContent || ''
  }));
  if (!fossgisResult.title.includes('Тихий маршрут') || !fossgisResult.status.includes('построен') || !fossgisResult.distance) {
    throw new Error('Quiet route FOSSGIS final fallback check failed: ' + JSON.stringify(fossgisResult));
  }
  console.log('PASS: FOSSGIS remains usable when both ORS and Valhalla are unavailable.');

  for (const provider of ['HeiGIT', 'Valhalla', 'FOSSGIS']) {
    await selectTestPoints();
    rejectAlternativesFor = provider;
    forceOrsFailure = provider !== 'HeiGIT';
    forceValhallaFailure = provider !== 'Valhalla';
    forceFossgisFailure = provider !== 'FOSSGIS';
    optionAttempts = [];
    await page.click('#quietBtn');
    await page.waitForFunction(name =>
      document.querySelector('#mapStatus').textContent.includes('более тихий вариант не подтверждён') &&
      document.querySelector('#routeDesc').textContent.includes(name) &&
      !document.querySelector('#quietBtn').disabled, provider, { timeout: 14000 });
    if (String(optionAttempts) !== 'true,false' || !await page.locator('path.qw-route').count()) {
      throw new Error(provider + ' failed to recover a pedestrian route after options rejection');
    }
    console.log('PASS: ' + provider + ' recovered the ordinary walking route with one retry.');
  }
  rejectAlternativesFor = '';

  offerSimilarRoute = true;
  await page.click('#quietBtn');
  await page.waitForFunction(() => document.getElementById('routeDesc')?.textContent.includes('почти совпадают'));
  if (!(await page.locator('#routeTitle').textContent()).includes('Пеший маршрут')) {
    throw new Error('A near-duplicate route was presented as a quiet detour.');
  }
  offerSimilarRoute = false;
  console.log('PASS: a near-duplicate alternative shows a durable overlap warning.');

  streetScenario = true;
  await selectTestPoints();
  await page.click('#fastBtn');
  await page.waitForFunction(() => document.getElementById('mapStatus')?.textContent === 'Пеший маршрут построен');
  forceFossgisFailure = true;
  await page.click('#quietBtn');
  await page.waitForFunction(() => document.getElementById('mapStatus')?.textContent.startsWith('Пеший маршрут сохранён'),
    null, { timeout: 14000 });
  if (!await page.locator('path.qw-route').count()) throw new Error('The previous walking route was lost');
  forceFossgisFailure = false;
  skipQuietSegment = true;
  await page.click('#quietBtn');
  await page.waitForFunction(() => document.getElementById('mapStatus')?.textContent.startsWith('Пеший маршрут сохранён'),
    null, { timeout: 14000 });
  if (!streetRequests) throw new Error('The quiet corridor was never requested');
  offerWaypointFallback = true;
  await page.click('#quietBtn');
  await page.waitForFunction(() => document.getElementById('mapStatus')?.textContent === 'Тихий маршрут построен',
    null, { timeout: 17000 });
  if ((await page.locator('#routeDesc').textContent()).includes('Тестовый тихий переулок')) {
    throw new Error('A single point was presented as a verified corridor');
  }
  offerWaypointFallback = false;
  skipQuietSegment = false;
  streetRequests = 0;
  await page.click('#quietBtn');
  await page.waitForFunction(() => document.getElementById('mapStatus')?.textContent === 'Тихий маршрут построен',
    null, { timeout: 14000 });
  if (streetRequests !== 2 || !(await page.locator('#routeDesc').textContent()).includes('Тестовый тихий переулок')) {
    throw new Error('Quiet mode did not build a route via the mapped quiet street');
  }
  streetScenario = false;
  console.log('PASS: walking route survives failures and a route that bypasses the selected segment is rejected.');

  returnReversedRoute = true;
  await page.click('#fastBtn');
  await page.waitForFunction(() => document.getElementById('mapStatus')?.textContent.includes('Не удалось построить маршрут'));
  if (await page.locator('#fastBtn').isDisabled()) throw new Error('Route controls stayed disabled after all providers failed.');
  returnReversedRoute = false;
  console.log('PASS: a provider response with reversed endpoints is rejected and the controls recover.');

  await page.click('#startNavBtn');
  await page.evaluate(() => {
    window.gpsCallbacks[0].success({ timestamp: Date.now() - 30000, coords: { latitude: 0, longitude: 0, accuracy: 10 } });
  });
  if (await page.locator('#stopNavBtn').isDisabled()) throw new Error('A stale GPS fix stopped navigation.');
  await page.click('#stopNavBtn');
  await page.click('#startNavBtn');
  await page.evaluate(() => window.gpsCallbacks[0].failure({ code: 1 }));
  if (await page.locator('#stopNavBtn').isDisabled()) throw new Error('The previous GPS session stopped the active session.');
  const clearedWatch = await page.evaluate(() => {
    window.gpsCallbacks[1].success({ timestamp: Date.now(), coords: { latitude: 0, longitude: 0, accuracy: 10 } });
    return window.clearedGpsWatch;
  });
  if (clearedWatch !== 2 || !(await page.locator('#navStatus').textContent()).includes('за пределами')) {
    throw new Error('A precise outside fix did not stop the current GPS session.');
  }
  console.log('PASS: stale GPS callbacks are ignored and a precise outside fix stops navigation.');

  const validGpx = '<?xml version="1.0"?><gpx version="1.1" creator="QuietWalk" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="45.04" lon="38.976"/><trkpt lat="45.041" lon="38.977"/></trkseg></trk></gpx>';
  await page.setInputFiles('#gpxInput', { name: 'quietwalk-valid.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(validGpx) });
  await page.waitForFunction(() => document.getElementById('routeTitle')?.textContent.includes('Импортированный GPX-маршрут'), { timeout: 15000 });
  const adygeaGpx = '<?xml version="1.0"?><gpx version="1.1" creator="QuietWalk" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="44.978" lon="38.968"/><trkpt lat="44.983" lon="38.979"/></trkseg></trk></gpx>';
  await page.setInputFiles('#gpxInput', { name: 'quietwalk-adygea.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(adygeaGpx) });
  await page.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('GPX загружен') && (document.getElementById('toast')?.textContent || '').includes('области QuietWalk'), { timeout: 15000 });
  if (!(await page.locator('#routeTitle').textContent()).includes('Импортированный GPX-маршрут')) throw new Error('Adygea route was not accepted by the QuietWalk service area');
  console.log('PASS: GPX route inside Adygea is accepted.');

  // Regression: route calculation, not just GPX import, must work inside Adygea.
  await page.click('#resetBtn');
  await page.fill('#searchInput', 'TEST_ADYGEA_START');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Адыгея'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.fill('#searchInput', 'TEST_ADYGEA_END');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.getElementById('searchInput')?.value || '').includes('Адыгея'), { timeout: 15000 });
  await page.evaluate(() => window.qwUseSearch());
  await page.click('#fastBtn');
  await page.waitForFunction(() => (document.getElementById('mapStatus')?.textContent || '').includes('Пеший маршрут построен'), { timeout: 20000 });
  const adygeaRoute = await page.evaluate(() => ({
    title: document.getElementById('routeTitle')?.textContent || '',
    distance: document.getElementById('distance')?.textContent || ''
  }));
  if (!adygeaRoute.title.includes('Пеший маршрут') || !adygeaRoute.distance) {
    throw new Error('Walking route inside Adygea was not built: ' + JSON.stringify(adygeaRoute));
  }
  console.log('PASS: pedestrian route calculation is accepted inside Adygea.');

  const outsideGpx = '<?xml version="1.0"?><gpx version="1.1" creator="QuietWalk" xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg><trkpt lat="41" lon="29"/><trkpt lat="41.001" lon="29.001"/></trkseg></trk></gpx>';
  await page.setInputFiles('#gpxInput', { name: 'quietwalk-outside.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(outsideGpx) });
  await page.waitForFunction(() => document.getElementById('toast')?.textContent.includes('внутри области QuietWalk'), { timeout: 10000 });
  console.log('PASS: GPX import accepts an in-region route and rejects outside coordinates.');

  await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, { timeout: 20000 });
  await page.context().setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => {
      const map = document.querySelector('#map.leaflet-container');
      const boundaryPaths = document.querySelectorAll('#map .leaflet-overlay-pane svg path').length;
      return !!map && boundaryPaths > 0;
    }, { timeout: 45000 });
    const offlineResult = await page.evaluate(() => ({
      leafletLoaded: !!window.L,
      mapCreated: !!document.querySelector('#map.leaflet-container'),
      boundaryLoaded: document.querySelectorAll('#map .leaflet-overlay-pane svg path').length > 0
    }));
    if (!offlineResult.leafletLoaded || !offlineResult.mapCreated || !offlineResult.boundaryLoaded) {
      throw new Error('Offline shell did not reopen correctly: ' + JSON.stringify(offlineResult));
    }
    await page.locator('#catalogRegion').selectOption('adygea');
    await page.locator('#catalogSearch').fill('козет');
    await page.locator('#listArea .item').filter({ hasText: 'Козет' }).getByRole('button', { name: 'Показать' })
      .click({ timeout: 10000 });
    await page.locator('.leaflet-popup-content').filter({ hasText: 'Козет' })
      .getByRole('button', { name: 'Поставить старт' }).click();
    if (!(await page.locator('#startLabel').textContent()).includes('44.99200')) {
      throw new Error('The saved place catalog is unavailable offline');
    }
    console.log('QUIETWALK_OFFLINE_RESULT=' + JSON.stringify(offlineResult));
  } finally {
    await page.context().setOffline(false);
  }

  const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  mobilePage.on('pageerror', error => errors.push('mobile pageerror: ' + error.message));
  const mobileResponse = await mobilePage.goto('http://127.0.0.1:4173/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
  if (!mobileResponse?.ok()) throw new Error('Mobile page did not load successfully');
  await mobilePage.waitForFunction(() => (document.getElementById('mapStatus')?.textContent || '').includes('Область QuietWalk: Краснодар и окрестности'), { timeout: 45000 });
  const mobileLayout = await mobilePage.evaluate(() => ({
    mapHeight: document.querySelector('.mapwrap')?.getBoundingClientRect().height || 0,
    viewportWidth: window.innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    routeHistoryTab: !!document.querySelector('[data-tab="history"]'),
    gpxImportButton: !!document.getElementById('importGpxBtn')
  }));
  if (mobileLayout.mapHeight < 300 || mobileLayout.documentWidth > mobileLayout.viewportWidth + 2 || !mobileLayout.routeHistoryTab || !mobileLayout.gpxImportButton) {
    throw new Error('Mobile layout check failed: ' + JSON.stringify(mobileLayout));
  }
  console.log('QUIETWALK_MOBILE_RESULT=' + JSON.stringify(mobileLayout));
  await mobilePage.close();

  if (errors.length) throw new Error('Uncaught browser errors: ' + errors.join(' | '));

  console.log('QUIETWALK_BROWSER_SMOKE_RESULT=' + JSON.stringify(result));
  console.log('PASS: app shell, service worker, manifest, cached boundary, Leaflet, region feature and navigation controls.');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
