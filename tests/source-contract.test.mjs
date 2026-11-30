import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(resolve(root, 'index.html'), 'utf8');

test('regional boundary is loaded from the bundled local asset', () => {
  assert.match(source, /krasnodar-krai\.geojson\.gz\.b64/);
  assert.match(source, /if\(!gj\)\s*\{\s*throw Error\(/);
  assert.match(source, /kraiGeometry=null;kraiGeometries=\[\];kraiBoundarySegments=\[\]/);
});

test('point checks fail closed until the exact geometry is available', () => {
  assert.match(source, /function inKrasnodarKrai\(lat,lon\)\{if\(!Number\.isFinite\(lat\)\|\|!Number\.isFinite\(lon\)[\s\S]{0,260}!kraiGeometry\)return false/);
  assert.match(source, /const KRAI_BOUNDS=\{south:43\.30,north:47\.90,west:36\.50,east:41\.90\}/);
});

test('every router response and final selected route is checked against the region', () => {
  assert.match(source, /routeInsideKrai\(route\)\?route:null/);
  assert.match(source, /return routeInsideKrai\(route\)\?route:null/);
  assert.match(source, /if\(!routeInsideKrai\(chosen\)\)throw Error\(/);
});

test('camera and map bounds remain constrained to the region', () => {
  assert.match(source, /function safeSetView\(latlng,zoom\)\{const ll=L\.latLng\(latlng\);if\(!inKrasnodarKrai\(ll\.lat,ll\.lng\)\)\{toast\(/);
  assert.match(source, /maxBounds:kraiBounds,maxBoundsViscosity:1/);
  assert.match(source, /map\.setMaxBounds\(b\)/);
  assert.match(source, /map\.on\('moveend',clampMapCamera\)/);
});

test('GPS ignores stale and inaccurate fixes and stops on a confirmed outside fix', () => {
  assert.match(source, /navigator\.geolocation\.watchPosition\(onNavigationPosition/);
  assert.match(source, /Date\.now\(\)-pos\.timestamp>20000/);
  assert.match(source, /if\(acc>60\)/);
  assert.match(source, /if\(acc<=35\)[\s\S]{0,180}stopNavigation\(\)/);
  assert.match(source, /navigator\.geolocation\.clearWatch\(watchId\)/);
});

test('rerouting is protected by a navigation session token', () => {
  assert.match(source, /navSession\+\+;navActive=true/);
  assert.match(source, /const session=navSession/);
  assert.match(source, /navActive&&navSession===session/);
  assert.match(source, /navSession\+\+;navActive=false/);
});

test('quietness score is clearly described as an estimate, not decibels', () => {
  assert.match(source, /Обе оценки модельные, по OpenStreetMap; не являются измерением децибел/);
});

test('GPS permission denial and synchronous browser errors cleanly stop navigation', () => {
  assert.match(source, /const handleGpsError=err=>/);
  assert.match(source, /if\(err\.code===1\)\{\s*stopNavigation\(\)/);
  assert.match(source, /watchId=navigator\.geolocation\.watchPosition/);
  assert.match(source, /catch\(error\)\{\s*const msg='Не удалось запустить GPS:/);
  assert.match(source, /stopNavigation\(\);\s*\$\('navStatus'\)\.textContent=msg/);
});

test('recent routes are persisted locally and replay is boundary-checked', () => {
  assert.match(source, /routeHistory=\(Array\.isArray\(store\.get\('routeHistory',\[\]\)\)/);
  assert.match(source, /store\.set\('routeHistory',routeHistory\)/);
  assert.match(source, /function restoreHistoryRoute\(id\)/);
  assert.match(source, /inKrasnodarKrai\(item\.start\?\.lat,item\.start\?\.lng\)/);
  assert.match(source, /inKrasnodarKrai\(item\.end\?\.lat,item\.end\?\.lng\)/);
  assert.match(source, /slice\(0,12\)/);
});

test('GPX import is size-limited and rejects any route outside the regional boundary', () => {
  assert.match(source, /function importGpx\(file\)/);
  assert.match(source, /file\.size>5\*1024\*1024/);
  assert.match(source, /nodes\.length>15000/);
  assert.match(source, /coords\.every\(\(\[lon,lat\]\)=>inKrasnodarKrai\(lat,lon\)\)/);
  assert.match(source, /if\(!routeInsideKrai\(imported\)\)/);
});


test('Adygea is included in the QuietWalk service area without an internal map cutout', () => {
  assert.match(source, /coordinates:\[g\.coordinates\[0\]\]/);
  assert.match(source, /kraiGeometries=matches\.map\(x=>\{const g=x\.geometry/);
  assert.doesNotMatch(source, /maskInteriorHoles|kraiMaskPane|kraiMaskLayer/);
  assert.match(source, /Краснодарский край \+ Адыгея/);
  assert.match(source, /inKrasnodarKrai\(lat,lon\)/);
});

test('classic full-colour OpenStreetMap tiles are preferred in light mode', () => {
  assert.ok(source.indexOf('https://tile.openstreetmap.org/{z}/{x}/{y}.png') < source.indexOf('https://basemaps.cartocdn.com/rastertiles/light_all/'),
    'standard OSM tiles should be preferred before the CARTO light fallback');
  assert.match(source, /\.qw-light-tiles\{filter:none\}/);
  assert.match(source, /\.leaflet-container\{background:#f2f0e9\}/);
  assert.doesNotMatch(source, /kraiMaskPane|fillRule:'evenodd'/);
});


test('the map remains fully tiled outside the highlighted QuietWalk service area', () => {
  assert.doesNotMatch(source, /kraiMaskPane|kraiMaskLayer|maskOuter/);
  assert.match(source, /L\.tileLayer\(t\.u/);
  assert.match(source, /maxBoundsViscosity:1/);
  assert.match(source, /\.leaflet-container\{background:#f2f0e9\}/);
});


test('Stage 4.3.2 accumulates OSM place evidence across bounded regional cells', () => {
  assert.match(source, /from '\.\/src\/data\/place-cache\.mjs'/);
  assert.match(source, /async function loadPlaces\(\)\{\s*if\(!kraiGeometry\)return;/);
  assert.match(source, /getPlaceCell\(center\.lat,center\.lng,KRAI_BOUNDS\)/);
  assert.match(source, /buildOverpassPlacesQuery\(cell\.bounds\)/);
  assert.match(source, /normalizeOSMFeatures\(data\.elements,inKrasnodarKrai\)/);
  assert.match(source, /mergePlaceCells\(cache,cell\.key,normalized\.slice\(0,180\)\)/);
  assert.match(source, /readPlaceCells\(nextCache\)/);
  assert.match(source, /osmPlacesRegionalCacheV1/);
  assert.match(source, /slice\(0,1200\)/);
});


test('automatic noise features share the OSM classifier and preserve road/rail metadata', () => {
  assert.match(source, /const split=splitOSMFeatures\(normalized\)/);
  assert.match(source, /split\.noiseFeatures\.map\(feature/);
  assert.match(source, /highway:feature\.tags\?\.highway/);
  assert.match(source, /railway:feature\.tags\?\.railway/);
});


test('quiet route loads corridor OSM evidence and scores both noise and quiet infrastructure', () => {
  assert.match(source, /buildOverpassRouteQuery/);
  assert.match(source, /async function loadRouteContext\(start,end\)/);
  assert.match(source, /normalizeOSMFeatures\(data\.elements,inKrasnodarKrai\)/);
  assert.match(source, /computeRoutePreference\(/);
  assert.match(source, /computeRouteQuietFeatureBonus\(/);
  assert.match(source, /Поддержка тихой инфраструктурой/);
  assert.match(source, /не децибелы и не гарантия фактической тишины/);
});

test('route-context cache is bounded and quiet-feature geometries outside the region are discarded', () => {
  assert.match(source, /version:3,key:cacheKey/);
  assert.match(source, /cached\.version===3/);
  assert.match(source, /cached\.version!==3/);
  assert.match(source, /Array\.isArray\(cached\.features\)/);
  assert.match(source, /if\(!cached\|\|cached\.version!==3/);
  assert.match(source, /expiresAt:Date\.now\(\)\+\(ranked\.length\?2\*60\*60\*1000:3\*60\*1000\)/);
  assert.match(source, /features:ranked/);
  assert.match(source, /feature\.geometry\.every\(point=>inKrasnodarKrai\(point\[1\],point\[0\]\)\)/);
  assert.match(source, /const nearby=\(context\.features\|\|\[\]\)\.map\(feature=>\(\{feature,distance:minDistanceToReportsForOne\(base\.geometry\.coordinates,feature\)\}\)\)/);
  assert.match(source, /\.filter\(item=>Number\.isFinite\(item\.distance\)&&item\.distance<2500\)/);
});

test('all selected route candidates remain subject to the existing exact regional geometry guard', () => {
  assert.match(source, /if\(!routeInsideKrai\(chosen\)\)throw Error\(/);
});


test('failed route-corridor lookup cannot reuse stale automatic noise features from another route', () => {
  assert.match(source, /routeQuietFeatures=quietFeatures\.filter\(feature=>minDistanceToReportsForOne\(base\.geometry\.coordinates,feature\)<500\)/);
  assert.match(source, /autoReports=\[\];\s*drawReports\(\);\s*toast\('Данные OSM для этого коридора недоступны/);
});


test('Overpass fallback uses a bounded total deadline rather than multiplying timeout by host count', () => {
  assert.match(source, /const deadline=Date\.now\(\)\+Math\.max\(1000,Math\.min\(60000,Number\(timeout\)\|\|18000\)\)/);
  assert.match(source, /const remaining=deadline-Date\.now\(\)/);
  assert.match(source, /AbortSignal\.timeout\(Math\.min\(2200,remaining\)\)/);
});


test('quiet-only OSM corridor data is included in the route explanation', () => {
  assert.match(source, /reports\.length\|\|autoReports\.length\|\|routeQuietFeatures\.length/);
  assert.match(source, /тихой инфраструктуры/);
  assert.match(source, /routeNoiseExplanation\(base,chosen\)/);
});

test('candidate scoring uses simplified route geometry for both noise and quiet-feature distances', () => {
  assert.match(source, /computeRoutePreference\(compact,\[\.\.\.reports,\.\.\.autoReports\],routeQuietFeatures,\(sample,feature\)=>minDistanceToReportsForOne\(sample,feature\)/);
  assert.match(source, /computeRouteQuietFeatureBonus\(coords,routeQuietFeatures,\(sample,feature\)=>minDistanceToReportsForOne\(sample,feature\)/);
});


test('quiet place map rendering draws detailed geometry only when every vertex is inside the service area', () => {
  assert.match(source, /raw\.every\(point=>Array\.isArray\(point\).*inKrasnodarKrai\(\+point\[1\],\+point\[0\]\)\)/);
  assert.match(source, /const isArea=closed&&!!\(p\.tags\?\.leisure\|\|p\.tags\?\.landuse\)/);
  assert.match(source, /L\.polygon\(latlngs,style\):L\.polyline\(latlngs,style\)/);
  assert.match(source, /simplifyNoiseGeometry\(raw,180,7\)/);
});


test('quiet routing requests native ORS alternatives and preserves the base route fallback', () => {
  assert.match(source, /alternative_routes:\{target_count:3,weight_factor:1\.4,share_factor:0\.6\}/);
  assert.match(source, /const candidates=\\[base,\\.\\.\\.\\(Array\\.isArray\\(base\\.alternatives\\)\\?base\\.alternatives:\\[\\]\\),\\.\\.\\.guidedCandidates,\\.\\.\\.fossgisCandidates\\]/);
  assert.match(source, /getValhallaQuietCandidates\(\[start,finish\],context.features\|\|\[\]\)/);
  assert.match(source, /attempts\.push\(baseBody\)/);
});

test('quiet-route labels only claim a quiet alternative when a different route was selected', () => {
  assert.match(source, /quietSelected=!!\(quiet&&chosen!==base\)/);
  assert.match(source, /lastRoute=\{quiet:quietSelected/);
  assert.match(source, /routeTitle'\)\.textContent=quietSelected\?'Тихий маршрут'/);
  assert.match(source, /Не найден подходящий альтернативный путь с преимуществом/);
});

test('route provider failures report both ORS and public fallback diagnostics without exposing API keys', () => {
  assert.match(source, /Не удалось построить пеший маршрут\. Проверьте доступность сети и сервисов маршрутизации/);
  assert.match(source, /fallbackError\.message/);
  assert.doesNotMatch(source, /orsKey\s*\+|Authorization[^\n]*orsKey[^\n]*toast/);
});


test('quiet-route detour limits keep the direct-distance value in scope with or without provider alternatives', () => {
  assert.match(source, /const maxDetour=base\.distance<2000\?/);
  assert.match(source, /const maxExtra=sensitivity===1\?550:sensitivity===3\?1400:950/);
});



test('stopping GPS navigation invalidates an in-flight automatic reroute', () => {
  assert.match(source, /async function rerouteFromCurrent\(lat,lon\)[\s\S]*?await buildRoute\(!!oldRoute\.quiet,\(\)=>navActive&&navSession===session\)/);
  assert.match(source, /function stopNavigation\(\)\{\s*navSession\+\+;navActive=false/);
});

test('walking route provider retries and OSM enrichment have bounded deadlines', () => {
  assert.match(source, /const deadline=Date\.now\(\)\+24000/);
  assert.match(source, /AbortSignal\.timeout\(remaining\(body\.alternative_routes\?8000:6500\)\)/);
  assert.match(source, /AbortSignal\.timeout\(remaining\(8000\)\)/);
  assert.match(source, /requestOverpass\(buildOverpassRouteQuery\(bounds\),5500\)/);
  assert.match(source, /if\(alternatives\)\{\s*attempts\.push\(\{\.\.\.baseBody,alternative_routes:/);
  assert.match(source, /if\(!attempts\.length\|\|alternatives\|\|polygons\)attempts\.push\(baseBody\)/);
  assert.match(source, /const contextPromise=quiet\?loadRouteContext\(a,b\)\.then\(async context=>\{/);
  assert.match(source, /routeQuietFeatures=split\.quietFeatures/);
  assert.match(source, /routeQuietFeatures=split\.quietFeatures;\s*autoReports=split\.noiseFeatures\.map/);
  assert.match(source, /routeBuildSequence\+\+;\$\('quietBtn'\)\.disabled=\$\('fastBtn'\)\.disabled=false/);
  assert.match(source, /const buildId=\+\+routeBuildSequence/);
  assert.match(source, /if\(!isCurrent\(\)\)return/);
  assert.match(source, /catch\(e\)\{if\(!isCurrent\(\)\)return;console\.error\(e\)/);
  assert.match(source, /if\(buildId===routeBuildSequence\)\$\('quietBtn'\)\.disabled=\$\('fastBtn'\)\.disabled=false/);
  assert.doesNotMatch(source, /AbortSignal\.timeout\(25000\)/);
  assert.doesNotMatch(source, /AbortSignal\.timeout\(22000\)/);
  assert.doesNotMatch(source.slice(source.indexOf('async function getFootRoute'),source.indexOf('function minDistanceToReports')), /AbortSignal\.timeout\(10000\)/);
  assert.doesNotMatch(source.slice(source.indexOf('async function getFootRoute'),source.indexOf('function minDistanceToReports')), /AbortSignal\.timeout\(14000\)/);
});


test('quiet routing asks the pedestrian graph to avoid mapped noise and favor mapped footways', () => {
  assert.match(source, /linear_cost_factors:factors/);
  assert.match(source, /getValhallaQuietCandidates\(\[start,finish\],context.features\|\|\[\]\)/);
  assert.match(source, /const candidates=\\[base,\\.\\.\\.\\(Array\\.isArray\\(base\\.alternatives\\)\\?base\\.alternatives:\\[\\]\\),\\.\\.\\.guidedCandidates,\\.\\.\\.fossgisCandidates\\]/);
  assert.doesNotMatch(source, /getFootRoute\(\[start,\[mid\.lng,mid\.lat\],finish\]\)/);
});

test('quiet route context is ranked against the actual routed geometry before scoring', () => {
  assert.match(source, /minDistanceToReportsForOne\(base\.geometry\.coordinates,feature\)/);
  assert.match(source, /\.filter\(item=>Number\.isFinite\(item\.distance\)&&item\.distance<2500\)/);
  assert.match(source, /\.sort\(\(a,b\)=>a\.distance-b\.distance\)\.slice\(0,160\)/);
});


test('quiet-route explanation uses the same route-wide score as candidate selection', () => {
  assert.match(source, /function routeNoiseExplanation\(base,chosen\)[\s\S]*?const evaluate=route=>computeRoutePreference/);
  assert.match(source, /const improvement=before\.score-after\.score/);
  assert.doesNotMatch(source, /item\.before<380&&item\.after-item\.before>45/);
});


test('recommended pedestrian routes are not falsely labelled as mathematically shortest', () => {
  assert.match(source, /preference:'recommended'/);
  assert.match(source, /Обычный пеший маршрут/);
  assert.doesNotMatch(source, /Кратчайш/);
});


test('Valhalla quiet routing uses graph-matched OSM line factors and remains bounded', () => {
  assert.match(source, /buildValhallaCostFactors\(features,\{maxFeatures:70,maxPoints:300\}\)/);
  assert.match(source, /alternates:2,linear_cost_factors:factors/);
  assert.match(source, /AbortSignal\.timeout\(7500\)/);
  assert.match(source, /routeInsideKrai\(candidate\)/);
});

test('quiet-route detour allowance is sensitivity-aware and no longer rejects all useful bypasses by a tight straight-line corridor', () => {
  assert.match(source, /const maxDetour=base\.distance<2000\?/);
  assert.match(source, /const maxExtra=sensitivity===1\?550:sensitivity===3\?1400:950/);
  assert.match(source, /const maxDistance=Math\.min\(base\.distance\*maxDetour,base\.distance\+maxExtra\)/);
  assert.doesNotMatch(source, /const noSpike=/);
});
