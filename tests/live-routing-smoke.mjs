import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { routesNearlyCoincide } from '../src/routing/quiet-score.mjs';

// Use shared route links to test actual public pedestrian providers without an
// API key or a dependency on geocoding. The CI job builds dist before this test.
const publishedUrl = process.env.QUIETWALK_URL;
const walks = [
  { city: 'Краснодар · повтор со второго скриншота', start: '45.02547,38.97908', end: '45.04169,38.98293', debug: true },
  { city: 'Краснодар · те же точки без Valhalla', start: '45.02547,38.97908', end: '45.04169,38.98293', debug: true, fossgisOnly: true },
  { city: 'Краснодар · холодный запуск без Overpass и Valhalla', start: '45.02547,38.97908', end: '45.04169,38.98293', debug: true, fossgisOnly: true, blockOverpass: true },
  { city: 'Краснодар · маршрут со скриншота', start: '45.02528,38.97889', end: '45.04123,38.98348' },
  { city: 'Краснодар', start: '45.035,38.975', end: '45.045,38.985' },
  { city: 'Краснодар · запад и центр', start: '45.033,38.939', end: '45.05,38.987' },
  { city: 'Краснодар · восток', start: '45.041,39.037', end: '45.065,39.052' },
  { city: 'Яблоновский', start: '44.978,38.968', end: '44.983,38.979' }
].filter(walk => !publishedUrl || walk.blockOverpass);
const providers = new Map([
  ['valhalla1.openstreetmap.de', 'Valhalla'],
  ['routing.openstreetmap.de', 'FOSSGIS']
]);
const server = publishedUrl ? null : await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true } });
const site = publishedUrl ?? server.resolvedUrls.local[0];
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  for (const { city, start, end, debug, fossgisOnly, blockOverpass } of walks) {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    if (fossgisOnly) await page.route('https://valhalla1.openstreetmap.de/**', route => route.abort());
    if (blockOverpass) await page.route(/https:\/\/(?:overpass-api\.de|overpass\.private\.coffee|ovp\.dresel\.systems|maps\.mail\.ru)\//, route => route.abort());
    const errors = [];
    const responses = [];
    const routingTrace = [];
    let walkingRoute;
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.text().startsWith('QuietWalk routing ')) routingTrace.push(message.text().slice('QuietWalk routing '.length));
    });
    page.on('response', response => {
      const provider = providers.get(new URL(response.url()).hostname);
      if (provider) responses.push({ provider, status: response.status() });
    });
    for (const mode of ['fast', 'quiet']) {
      responses.length = 0;
      if (mode === 'fast') {
        const query = new URLSearchParams({ start, end, mode });
        if (debug) query.set('debugRouting','1');
        const url = new URL(site);
        for (const [key, value] of query) url.searchParams.set(key, value);
        const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
        assert.ok(response?.ok(), 'QuietWalk page failed to load');
        await page.waitForFunction(() => document.querySelector('#endLabel').textContent.includes(','));
      } else {
        await page.click('#quietBtn');
      }
      const success = mode === 'fast' ? ['Пеший маршрут построен'] :
        ['Тихий маршрут построен', 'Пеший маршрут сохранён · более тихий вариант не подтверждён'];
      await page.waitForFunction(outcomes => outcomes.includes(document.querySelector('#mapStatus').textContent),
        [...success, 'Не удалось построить маршрут'], { timeout: 20000 });
      const result = await page.evaluate(() => ({
        status: document.querySelector('#mapStatus').textContent,
        distance: parseFloat(document.querySelector('#distance').textContent),
        duration: document.querySelector('#duration').textContent,
        description: document.querySelector('#routeDesc').textContent,
        visible: !!document.querySelector('.leaflet-overlay-pane path.qw-route')?.getAttribute('d'),
        toast: document.querySelector('#toast').textContent
      }));
      console.log(JSON.stringify({ city, mode, responses, ...result }));
      if (debug && mode === 'quiet') console.log('::notice::Диагностика ' + routingTrace.join(' | '));
      assert.ok(success.includes(result.status) && result.visible && result.distance > 0 && result.distance < 10, JSON.stringify(result));
      assert.match(result.duration, /[1-9]\d*\s*(мин|ч)/);
      const verified = responses.some(({ status, provider }) => status === 200 && result.description.includes(provider));
      const keptWalkingRoute = mode === 'quiet' && result.status.startsWith('Пеший маршрут сохранён');
      assert.ok(verified || keptWalkingRoute, 'Rendered route must come from a successful public pedestrian request');
      if (mode === 'quiet' && blockOverpass) {
        assert.match(result.description, /из локальной копии OpenStreetMap/);
        assert.equal(result.status, 'Тихий маршрут построен');
      }
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.click('#downloadGeoBtn')
      ]);
      const exported = JSON.parse(await readFile(await download.path(), 'utf8')).features[0];
      assert.equal(exported.geometry.type, 'LineString');
      assert.ok(exported.geometry.coordinates.length > 1);
      if (mode === 'fast') walkingRoute = exported;
      else if (keptWalkingRoute) assert.deepEqual(exported.geometry, walkingRoute.geometry);
      else assert.ok(!routesNearlyCoincide(walkingRoute.geometry.coordinates, exported.geometry.coordinates),
        'The exported quiet route must be visibly distinct from the ordinary walk');
      console.log('::notice::' + [city,mode,result.status,result.distance+' км',result.duration,result.description].join(' | '));
      assert.deepEqual(errors, []);
    }
    await page.close();
  }
} finally {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
}
