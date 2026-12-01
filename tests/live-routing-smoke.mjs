import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require('playwright');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.html':'text/html; charset=utf-8','.b64':'text/plain; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json; charset=utf-8','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname),target=path.resolve(root,'.'+pathname);
 if(!target.startsWith(root+path.sep)&&target!==path.join(root,'index.html')){res.writeHead(403).end('Forbidden');return}
 fs.readFile(target,(err,data)=>{if(err){res.writeHead(404).end('Not found');return}res.writeHead(200,{'content-type':mime[path.extname(target)]||'application/octet-stream'});res.end(data)});
});
let browser;
try{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4174,'127.0.0.1',resolve)});
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'}),page=await context.newPage();
 const errors=[],providerResponses=[];
 page.on('pageerror',error=>errors.push(error.message));
 page.on('requestfailed',request=>{if(/valhalla1\\.openstreetmap\\.de|routing\\.openstreetmap\\.de/.test(request.url())){const failure=request.failure()?.errorText||'request failed';if(!/ERR_ABORTED|aborted/i.test(failure))errors.push(new URL(request.url()).hostname+': '+failure)}});
 page.on('response',response=>{if(/valhalla1\.openstreetmap\.de|routing\.openstreetmap\.de/.test(response.url()))providerResponses.push({host:new URL(response.url()).hostname,status:response.status()})});
 await page.addInitScript(()=>localStorage.setItem('qwmax_orsKey',JSON.stringify('')));
 await page.route('https://nominatim.openstreetmap.org/search?**',async route=>{
  const q=new URL(route.request().url()).searchParams.get('q')||'',start=q.includes('TEST_START');
  const item=start?{lat:'45.035',lon:'38.975',display_name:'TEST_START, Краснодар, Россия'}:{lat:'45.045',lon:'38.985',display_name:'TEST_END, Краснодар, Россия'};
  await route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify([item])});
 });
 await page.route('https://ovp.dresel.systems/api/interpreter',async route=>route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({elements:[]})}));
 const response=await page.goto('http://127.0.0.1:4174/index.html',{waitUntil:'domcontentloaded',timeout:45000});
 if(!response?.ok())throw Error('QuietWalk page failed to load');
 await page.waitForFunction(()=>(document.getElementById('mapStatus')?.textContent||'').includes('Область QuietWalk: Краснодарский край + Адыгея'),{timeout:45000});
 await page.fill('#searchInput','TEST_START');await page.click('#searchBtn');
 await page.waitForFunction(()=>(document.getElementById('searchInput')?.value||'').includes('Краснодар'),{timeout:10000});await page.evaluate(()=>window.qwUseSearch());
 await page.fill('#searchInput','TEST_END');await page.click('#searchBtn');
 await page.waitForFunction(()=>(document.getElementById('searchInput')?.value||'').includes('Краснодар'),{timeout:10000});await page.evaluate(()=>window.qwUseSearch());
 const startedAt=Date.now();await page.click('#fastBtn');
 await page.waitForFunction(()=>{const status=document.getElementById('mapStatus')?.textContent||'';return status.includes('Кратчайший пеший маршрут построен')||status.includes('Не удалось построить маршрут')},{timeout:14000});
 const result=await page.evaluate(()=>({status:document.getElementById('mapStatus')?.textContent||'',title:document.getElementById('routeTitle')?.textContent||'',distance:document.getElementById('distance')?.textContent||'',toast:document.getElementById('toast')?.textContent||''}));
 const elapsedMs=Date.now()-startedAt;console.log('QUIETWALK_LIVE_ROUTING='+JSON.stringify({...result,elapsedMs,providerResponses,errors}));
 if(!result.status.includes('Кратчайший пеший маршрут построен')||!result.distance||!providerResponses.some(item=>item.status===200)||errors.length)throw Error('Live browser pedestrian routing failed: '+JSON.stringify({...result,elapsedMs,providerResponses,errors}));
 console.log('PASS: a real public pedestrian provider built an in-region route in the browser.');

 const quietStartedAt=Date.now();
 await page.click('#quietBtn');
 await page.waitForFunction(()=>{
  const status=document.getElementById('mapStatus')?.textContent||'';
  return status.includes('Тихий маршрут построен')||status.includes('Построен кратчайший пеший маршрут — тихий обход не найден')||status.includes('Не удалось построить маршрут');
 },{timeout:16000});
 const quietResult=await page.evaluate(()=>({status:document.getElementById('mapStatus')?.textContent||'',title:document.getElementById('routeTitle')?.textContent||'',distance:document.getElementById('distance')?.textContent||'',description:document.getElementById('routeDesc')?.textContent||''}));
 const quietElapsedMs=Date.now()-quietStartedAt;
 console.log('QUIETWALK_LIVE_QUIET_ROUTING='+JSON.stringify({...quietResult,quietElapsedMs,providerResponses,errors}));
 if(!quietResult.status.toLowerCase().includes('построен')||!quietResult.distance||quietElapsedMs>16000||errors.length)throw Error('Live quiet-mode fallback failed: '+JSON.stringify({...quietResult,quietElapsedMs,providerResponses,errors}));
 console.log('PASS: live quiet mode returns a real pedestrian route and clearly reports when mapped evidence does not justify a quiet detour.');
}finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
