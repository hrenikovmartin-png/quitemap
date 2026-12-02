import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

// Use shared route links to test actual public pedestrian providers without an
// API key or a dependency on geocoding. The CI job builds dist before this test.
const walks = [
  { city: 'Краснодар', start: '45.035,38.975', end: '45.045,38.985' },
  { city: 'Майкоп', start: '44.609,40.100', end: '44.610,40.110' }
];
const providers = new Map([
  ['valhalla1.openstreetmap.de', 'Valhalla'],
  ['routing.openstreetmap.de', 'FOSSGIS']
]);
const server = await preview({ preview: { host: '127.0.0.1', port: 4174, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  for (const { city, start, end } of walks) {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors = [];
    const responses = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', response => {
      const provider = providers.get(new URL(response.url()).hostname);
      if (provider) responses.push({ provider, status: response.status() });
    });
    for (const mode of ['fast', 'quiet']) {
      responses.length = 0;
      if (mode === 'fast') {
        const query = new URLSearchParams({ start, end, mode });
        const response = await page.goto(server.resolvedUrls.local[0] + '?' + query, { waitUntil: 'domcontentloaded' });
        assert.ok(response?.ok(), 'QuietWalk page failed to load');
        await page.waitForFunction(() => document.querySelector('#endLabel').textContent.includes(','));
      } else {
        await page.click('#quietBtn');
      }
      const success = mode === 'fast' ? ['Пеший маршрут построен'] :
        ['Тихий маршрут построен', 'Построен кратчайший пеший маршрут — тихий обход не найден'];
      await page.waitForFunction(outcomes => outcomes.includes(document.querySelector('#mapStatus').textContent),
        [...success, 'Не удалось построить маршрут'], { timeout: 16000 });
      const result = await page.evaluate(() => ({
        status: document.querySelector('#mapStatus').textContent,
        distance: parseFloat(document.querySelector('#distance').textContent),
        duration: document.querySelector('#duration').textContent,
        description: document.querySelector('#routeDesc').textContent,
        visible: !!document.querySelector('.leaflet-overlay-pane path.qw-route')?.getAttribute('d'),
        toast: document.querySelector('#toast').textContent
      }));
      console.log(JSON.stringify({ city, mode, responses, ...result }));
      assert.ok(success.includes(result.status) && result.visible && result.distance > 0 && result.distance < 10);
      assert.match(result.duration, /[1-9]\d*\s*(мин|ч)/);
      assert.ok(responses.some(({ status, provider }) => status === 200 && result.description.includes(provider)),
        'Rendered route must come from a successful public pedestrian request in this mode');
      assert.deepEqual(errors, []);
    }
    await page.close();
  }
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
