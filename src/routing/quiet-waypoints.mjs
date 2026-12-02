import { haversine, nearestRouteSegment } from '../navigation/geometry.mjs';

const WALKABLE = new Set(['footway', 'pedestrian', 'path', 'living_street', 'residential', 'unclassified', 'service', 'cycleway']);
const RESTRICTED = new Set(['no', 'private', 'customers', 'destination', 'permit']);
const PUBLIC_FOOT = new Set(['yes', 'designated', 'permissive']);

export function isQuietWaypointWay(feature) {
  const tags = feature?.tags;
  return feature?.osmType === 'way' && feature.kind === 'quiet-feature' &&
    WALKABLE.has(tags?.highway) && tags.area !== 'yes' && !RESTRICTED.has(tags.foot) &&
    (!RESTRICTED.has(tags.access) || PUBLIC_FOOT.has(tags.foot)) &&
    (tags.highway !== 'cycleway' || PUBLIC_FOOT.has(tags.foot)) &&
    Array.isArray(feature.geometry) && feature.geometry.length >= 2;
}

// Sample actual way segments rather than aiming at park centroids, private
// drives, or hand-placed points that may lie on the wrong side of a river.
export function chooseQuietWaypoints(base, features, maxExtra, isInside, localCost = () => 0) {
  if (!Array.isArray(base) || base.length < 2) return [];
  const start = base[0], end = base.at(-1);
  const length = base.slice(1).reduce((sum, point, index) => sum + haversine(base[index], point), 0);
  if (length < 250) return [];
  const clearance = Math.min(280, length * 0.18);
  const ranked = [];
  for (const feature of features) {
    if (!isQuietWaypointWay(feature)) continue;
    for (let i = 1; i < feature.geometry.length; i++) {
      const a = feature.geometry[i - 1], b = feature.geometry[i];
      if (!a?.every(Number.isFinite) || !b?.every(Number.isFinite)) continue;
      const distance = haversine(a, b);
      if (distance < 12) continue;
      const samples = Math.min(5, Math.ceil(distance / 100));
      for (let j = 0; j < samples; j++) {
        const t = (j + 0.5) / samples;
        const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        const [lng, lat] = point;
        const fromStart = haversine(start, point), fromEnd = haversine(end, point);
        if (Math.min(fromStart, fromEnd) < clearance || fromStart + fromEnd > length + maxExtra ||
            !isInside(lat, lng)) continue;
        const offset = nearestRouteSegment({ lat, lng }, base).distance;
        if (offset < 45 || offset > Math.min(650, maxExtra / 2 + 60)) continue;
        const middlePenalty = 70 * Math.abs(fromStart - fromEnd) / (fromStart + fromEnd);
        ranked.push({ point, feature, score: Math.abs(180 - offset) * 0.4 + middlePenalty });
      }
    }
  }
  ranked.sort((a, b) => a.score - b.score);
  const shortlist = [];
  for (const item of ranked) {
    if (shortlist.some(other => haversine(other.point, item.point) < 70)) continue;
    shortlist.push({ ...item, score: item.score + localCost(item.point) });
    if (shortlist.length === 36) break;
  }
  shortlist.sort((a, b) => a.score - b.score);
  const first = shortlist[0];
  if (!first) return [];
  const second = shortlist.find(item => haversine(first.point, item.point) >= Math.min(280, length * 0.3));
  return second ? [first, second] : [first];
}
