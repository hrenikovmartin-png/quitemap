import { chromium } from 'playwright';

const url = process.env.QUIETWALK_URL || 'https://hrenikovmartin-png.github.io/quitemap/';
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: 'block',
    ignoreHTTPSErrors: false
  });
  const page = await context.newPage();
  const pageErrors = [];
  const failedRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('requestfailed', request => {
    const failure = request.failure()?.errorText || 'request failed';
    if (!/ERR_ABORTED|aborted/i.test(failure)) {
      failedRequests.push({ url: request.url(), failure });
    }
  });
  await page.addInitScript(() => {
    try { localStorage.setItem('qwmax_orsKey', JSON.stringify('')); } catch {}
  });
  await page.route('https://nominatim.openstreetmap.org/search?**', async route => {
    const query = new URL(route.request().url()).searchParams.get('q') || '';
    const start = query.includes('TEST_START');
    const item = start
      ? { lat: '45.035', lon: '38.975', display_name: 'TEST_START, Краснодар, Россия' }
      : { lat: '45.045', lon: '38.985', display_name: 'TEST_END, Краснодар, Россия' };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify([item])
    });
  });
  const response = await page.goto(url + (url.includes('?') ? '&' : '?') + 'production-smoke=' + Date.now(), {
    waitUntil: 'domcontentloaded',
    timeout: 60000
  });
  if (!response?.ok()) throw new Error('Production page HTTP status: ' + (response?.status() ?? 'no response'));
  await page.waitForFunction(() => {
    const status = document.getElementById('mapStatus')?.textContent || '';
    return status.includes('Область QuietWalk: Краснодар и окрестности') ||
      status.includes('локальный файл границы') || status.includes('не удалось загрузить');
  }, { timeout: 60000 });
  const startup = await page.evaluate(() => ({
    title: document.title,
    status: document.getElementById('mapStatus')?.textContent || '',
    map: !!document.querySelector('#map.leaflet-container'),
    leaflet: !!window.L,
    startButton: !!document.querySelector('#fastBtn'),
    quietButton: !!document.querySelector('#quietBtn'),
    boundaryLoaded: !!document.querySelector('#map.leaflet-container') && (document.getElementById('mapStatus')?.textContent || '').includes('Область QuietWalk')
  }));
  console.log('PRODUCTION_STARTUP=' + JSON.stringify(startup));
  if (!startup.map || !startup.leaflet || !startup.startButton || !startup.boundaryLoaded) {
    throw new Error('Published map/boundary did not initialize: ' + JSON.stringify(startup));
  }
  await page.locator('#catalogSearch').fill('чистяковская');
  await page.locator('#listArea .item').filter({ hasText: 'Чистяковская роща' }).getByRole('button', { name: 'Показать' })
    .waitFor({ state: 'visible', timeout: 12000 });
  await page.locator('#catalogSearch').fill('');

  await page.fill('#searchInput', 'TEST_START');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.querySelector('.leaflet-popup-content')?.textContent || '').includes('TEST_START'));
  await page.evaluate(() => window.qwUseSearch());
  await page.fill('#searchInput', 'TEST_END');
  await page.click('#searchBtn');
  await page.waitForFunction(() => (document.querySelector('.leaflet-popup-content')?.textContent || '').includes('TEST_END'));
  await page.evaluate(() => window.qwUseSearch());
  const routeStart = Date.now();
  await page.click('#fastBtn');
  await page.waitForFunction(() => {
    const status = document.getElementById('mapStatus')?.textContent || '';
    return status.includes('Пеший маршрут построен') || status.includes('Не удалось построить маршрут');
  }, { timeout: 25000 });
  const walking = await page.evaluate(() => ({
    status: document.getElementById('mapStatus')?.textContent || '',
    distance: document.getElementById('distance')?.textContent || '',
    duration: document.getElementById('duration')?.textContent || '',
    routeVisible: !!document.querySelector('.leaflet-overlay-pane path.qw-route')
  }));
  walking.elapsedMs = Date.now() - routeStart;
  console.log('PRODUCTION_WALKING=' + JSON.stringify(walking));
  if (!walking.status.includes('Пеший маршрут построен') || !walking.distance || !walking.routeVisible) {
    throw new Error('Published ordinary pedestrian routing failed: ' + JSON.stringify(walking));
  }

  await page.click('#quietBtn');
  await page.waitForFunction(() => {
    const status = document.getElementById('mapStatus')?.textContent || '';
    return status.includes('Тихий маршрут построен') ||
      status.includes('Пеший маршрут сохранён · более тихий вариант не подтверждён') ||
      status.includes('Не удалось построить маршрут');
  }, { timeout: 30000 });
  const quiet = await page.evaluate(() => ({
    status: document.getElementById('mapStatus')?.textContent || '',
    distance: document.getElementById('distance')?.textContent || '',
    duration: document.getElementById('duration')?.textContent || '',
    description: document.getElementById('routeDesc')?.textContent || '',
    routeVisible: !!document.querySelector('.leaflet-overlay-pane path.qw-route')
  }));
  console.log('PRODUCTION_QUIET=' + JSON.stringify(quiet));
  if (!quiet.status.toLowerCase().includes('построен') || !quiet.distance || !quiet.routeVisible) {
    throw new Error('Published quiet-mode route flow failed: ' + JSON.stringify(quiet));
  }
  if (pageErrors.length) throw new Error('Browser JS errors: ' + JSON.stringify(pageErrors));
  console.log('PASS: deployed GitHub Pages map, regional boundary, walking route and quiet-mode flow work in Chromium.');
} catch (error) {
  console.error('PRODUCTION_SMOKE_FAILURE=' + (error?.stack || error));
  throw error;
} finally {
  await browser.close();
}
