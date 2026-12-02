import { haversine, nearestRouteSegment } from '../navigation/geometry.mjs';
const WALKABLE = new Set(['footway', 'pedestrian', 'path', 'living_street', 'residential', 'unclassified', 'service', 'cycleway']);
const RESTRICTED = new Set(['no', 'private', 'customers', 'destination', 'permit']);
const PUBLIC_FOOT = new Set(['yes', 'designated', 'permissive']);

function isPublicWalkway(feature) {
  const tags = feature?.tags;
  return feature?.osmType === 'way' && ['quiet-feature', 'local-walk'].includes(feature.kind) &&
    WALKABLE.has(tags?.highway) && tags.area !== 'yes' && !RESTRICTED.has(tags.foot) &&
    (!RESTRICTED.has(tags.access) || PUBLIC_FOOT.has(tags.foot)) &&
    (tags.highway !== 'cycleway' || PUBLIC_FOOT.has(tags.foot)) &&
    tags.service !== 'driveway' && Array.isArray(feature.geometry) && feature.geometry.length >= 2;
}

function measureLine(line) {
  const cumulative = [0];
  for (let i = 1; i < line.length; i++) cumulative.push(cumulative[i - 1] + haversine(line[i - 1], line[i]));
  return cumulative;
}

function samplesAlong(line, spacing) {
  const cumulative = measureLine(line);
  const length = cumulative.at(-1);
  const count = Math.ceil(length / spacing);
  if (!Number.isFinite(count) || count < 1) return [];
  let segment = 1;
  return Array.from({ length: count + 1 }, (_, index) => {
    const along = length * index / count;
    while (segment < line.length - 1 && cumulative[segment] < along) segment++;
    const width = cumulative[segment] - cumulative[segment - 1];
    const t = width > 0 ? (along - cumulative[segment - 1]) / width : 0;
    const a = line[segment - 1], b = line[segment];
    return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], along };
  });
}

function project(point, line, cumulative) {
  const [lng, lat] = point;
  const { index, fraction, distance } = nearestRouteSegment({ lat, lng }, line);
  const along = index < 0 ? NaN : cumulative[index] + fraction * (cumulative[index + 1] - cumulative[index]);
  return { distance, along };
}

// Generate bounded chunks from mapped geometry. Names are used only for display.
export function chooseQuietCorridors(base, features, maxExtra, isInside, localCost = () => 0) {
  if (!Array.isArray(base) || base.length < 2) return [];
  const cumulative = measureLine(base);
  const length = cumulative.at(-1);
  if (length < 250 || maxExtra < 45) return [];
  const start = base[0], finish = base.at(-1);
  const clearance = Math.min(140, length * 0.13);
  const ranked = [];
  for (const feature of features) {
    if (!isPublicWalkway(feature)) continue;
    if (!feature.geometry.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) continue;
    // Clip the search to chunks, so very long ways can still contribute local walks.
    const trackLength = measureLine(feature.geometry).at(-1);
    if (trackLength < 90) continue;
    const samples = samplesAlong(feature.geometry, Math.max(26, trackLength / 160)).map(sample => {
      const { along: progress, distance } = project(sample.point, base, cumulative);
      return { ...sample, progress, distance };
    });
    for (let i = 0; i < samples.length - 4; i += 2) {
      for (let j = i + 4; j < samples.length; j += 2) {
        const span = samples[j].along - samples[i].along;
        if (span > 380) break;
        if (span < 90) continue;
        const chunk = samples.slice(i, j + 1);
        const forward = chunk[0].progress < chunk.at(-1).progress;
        if ((!forward && feature.tags['oneway:foot'] === 'yes') ||
            (forward && feature.tags['oneway:foot'] === '-1')) continue;
        const ordered = forward ? chunk : chunk.reverse();
        const entry = ordered[0], exit = ordered.at(-1);
        if (exit.progress - entry.progress < span * 0.38) continue;
        if (haversine(start, entry.point) < clearance || haversine(exit.point, finish) < clearance) continue;
        if (haversine(start, entry.point) + span + haversine(exit.point, finish) > length + maxExtra) continue;
        if (ordered.some(({ point: [lon,lat], distance }) =>
          !isInside(lat,lon) || distance > Math.min(500, maxExtra / 2 + 60))) continue;
        const outside = ordered.filter(sample => sample.distance > 40).length / ordered.length;
        if (outside < 0.75) continue;
        const middle = ordered[Math.floor(ordered.length / 2)];
        const progress = (entry.progress + exit.progress) / 2;
        const score = Math.abs(middle.distance - 140) * 0.45 - span * 0.23 +
          Math.abs(progress / length - 0.5) * 40 + (feature.kind === 'local-walk' ? 12 : 0);
        ranked.push({ entry: entry.point, exit: exit.point, center: middle.point, path: ordered.map(s => s.point),
          feature, score });
      }
    }
  }
  ranked.sort((a,b) => a.score - b.score);
  const shortlist = [];
  for (const candidate of ranked) {
    if (shortlist.some(other => haversine(candidate.center, other.center) < 70)) continue;
    shortlist.push({ ...candidate, score: candidate.score + localCost(candidate.center) });
    if (shortlist.length >= 24) break;
  }
  shortlist.sort((a,b) => a.score - b.score);
  const first = shortlist[0];
  if (!first) return [];
  const second = shortlist.find(item => haversine(first.center, item.center) >= Math.min(220, length * 0.25));
  return second ? [first, second] : [first];
}

export function followsQuietCorridor(route, corridor) {
  const cumulative = measureLine(route);
  const intended = samplesAlong(corridor.path, 18);
  if (intended.length < 2) return false;
  const fixes = intended.map(({point}) => project(point, route, cumulative));
  const first = fixes[0], last = fixes.at(-1);
  const span = intended.at(-1).along;
  const travelled = last.along - first.along;
  if (first.distance > 22 || last.distance > 22 || !(travelled >= span * 0.65 && travelled <= span * 1.65 + 25)) return false;
  let matched = 0, progress = first.along;
  for (const fix of fixes) {
    if (fix.distance > 22 || fix.along + 8 < progress || fix.along > last.along + 8) continue;
    matched++;
    progress = Math.max(progress, fix.along);
  }
  return matched / fixes.length >= 0.85;
}

export function passesWaypointWithoutBacktrack(route, waypoint) {
  const cumulative = measureLine(route);
  const { distance, along } = project(waypoint, route, cumulative);
  if (distance > 35 || !Number.isFinite(along)) return false;
  const positionAt = distanceAlong => {
    let i = 1;
    while (i < route.length - 1 && cumulative[i] < distanceAlong) i++;
    const a = route[i - 1], b = route[i];
    const width = cumulative[i] - cumulative[i - 1];
    const t = width > 0 ? (distanceAlong - cumulative[i - 1]) / width : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  for (const offset of [24, 45, 70]) {
    if (along < offset || along + offset > cumulative.at(-1)) continue;
    if (haversine(positionAt(along - offset), positionAt(along + offset)) < 14) return false;
  }
  return true;
}
