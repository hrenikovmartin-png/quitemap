import { nearestRouteSegment } from './geometry.mjs';

export const SERVICE_AREA_STATUS = 'Область QuietWalk: Краснодар и окрестности';
export const KRASNODAR_CENTER = [45.04, 38.976];

export function pointInRing(lon, lat, ring) {
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [x, y] = ring[i - 1];
    const [nextX, nextY] = ring[i];
    const dx = nextX - x;
    const dy = nextY - y;
    const length = Math.hypot(dx, dy);
    if (!length) continue;
    const cross = (lon - x) * dy - (lat - y) * dx;
    const along = ((lon - x) * dx + (lat - y) * dy) / length;
    if (Math.abs(cross) <= 1e-8 * length && along >= -1e-8 && along <= length + 1e-8) return true;
    if ((y > lat) !== (nextY > lat) && lon < x + (lat - y) * dx / dy) inside = !inside;
  }
  return inside;
}

function intersectionFraction(a, b, c, d) {
  const rx = b[0] - a[0], ry = b[1] - a[1];
  const sx = d[0] - c[0], sy = d[1] - c[1];
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < 1e-15) return null;
  const qx = c[0] - a[0], qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / denominator;
  const u = (qx * ry - qy * rx) / denominator;
  return t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9 ? t : null;
}

export function createServiceArea(feature) {
  const ring = feature?.geometry?.coordinates?.[0];
  if (feature?.geometry?.type !== 'Polygon' || feature.geometry.coordinates.length !== 1 ||
      !Array.isArray(ring) || ring.length < 4 ||
      !ring.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
        Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90) ||
      ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) {
    throw new Error('Некорректная граница области QuietWalk');
  }
  const lons = ring.map(p => p[0]), lats = ring.map(p => p[1]);
  const bounds = { west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) };
  const contains = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= bounds.south && lat <= bounds.north && lon >= bounds.west && lon <= bounds.east &&
    pointInRing(lon, lat, ring);
  const containsLine = line => {
    if (!Array.isArray(line) || line.length < 2 ||
        !line.every(p => Array.isArray(p) && contains(p[1], p[0]))) return false;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const cuts = [0, 1];
      for (let j = 1; j < ring.length; j++) {
        const t = intersectionFraction(a, b, ring[j - 1], ring[j]);
        if (t !== null) cuts.push(t);
      }
      cuts.sort((x, y) => x - y);
      for (let j = 1; j < cuts.length; j++) {
        const t = (cuts[j - 1] + cuts[j]) / 2;
        if (!contains(a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t)) return false;
      }
    }
    return true;
  };
  const nearest = location => {
    const { index, fraction } = nearestRouteSegment(location, ring);
    if (index < 0) return KRASNODAR_CENTER;
    const a = ring[index], b = ring[index + 1];
    return [a[1] + (b[1] - a[1]) * fraction, a[0] + (b[0] - a[0]) * fraction];
  };
  return { bounds, contains, containsLine, nearest };
}
