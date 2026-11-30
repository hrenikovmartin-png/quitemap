const NOISE_FACTORS = {
  motorway: 4.0, motorway_link: 3.5, trunk: 3.6, trunk_link: 3.1,
  primary: 3.0, primary_link: 2.6, secondary: 2.3, secondary_link: 2.0,
  tertiary: 1.7, tertiary_link: 1.5, unclassified: 0.92, residential: 0.88
};

const QUIET_FACTORS = {
  'pedestrian-way': 0.62,
  'hiking-route': 0.68,
  'calm-street': 0.76,
  'low-speed-street': 0.82,
  'traffic-calmed': 0.9
};

/**
 * Build Valhalla linear_cost_factors from OSM line geometry.
 * The factors are soft preferences: noisy mapped edges cost more and
 * mapped pedestrian/calm ways cost less. Green polygons and point-only
 * features are intentionally excluded because they cannot be edge-matched.
 */
export function buildValhallaCostFactors(features, { maxFeatures = 70, maxPoints = 300 } = {}) {
  if (!Array.isArray(features) || !Number.isInteger(maxFeatures) || maxFeatures < 1 ||
      !Number.isInteger(maxPoints) || maxPoints < 2) return [];

  const candidates = [];
  for (const feature of features) {
    const sourceGeometry = Object.prototype.hasOwnProperty.call(feature || {}, 'routingGeometry') ? feature.routingGeometry : feature?.geometry;
    if (!Array.isArray(sourceGeometry) || sourceGeometry.length < 2) continue;
    const highway = String(feature?.tags?.highway || feature?.highway || '');
    let factor = null;
    if (feature.kind === 'noise') factor = NOISE_FACTORS[highway] ?? null;
    else if (feature.kind === 'quiet-feature') factor = QUIET_FACTORS[feature.category] ?? null;
    if (!Number.isFinite(factor) || factor === 1) continue;

    const clean = sourceGeometry.filter(point =>
      Array.isArray(point) && point.length >= 2 &&
      Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])) &&
      Number(point[0]) >= -180 && Number(point[0]) <= 180 &&
      Number(point[1]) >= -90 && Number(point[1]) <= 90
    ).map(point => [Number(point[0]), Number(point[1])]);
    if (clean.length < 2) continue;
    // Do not decimate long road geometry uniformly: that would cut corners
    // and could stop matching the actual edges in Valhalla's graph.
    if (clean.length > maxPoints) continue;
    const coordinates = clean;
    candidates.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: { factor },
      kind: feature.kind
    });
  }

  const noise = candidates.filter(item => item.kind === 'noise');
  const quiet = candidates.filter(item => item.kind === 'quiet-feature');
  const noiseLimit = Math.floor(maxFeatures / 2);
  const quietLimit = maxFeatures - noiseLimit;
  const selected = [...noise.slice(0, noiseLimit), ...quiet.slice(0, quietLimit)];
  if (selected.length < maxFeatures) {
    selected.push(...noise.slice(noiseLimit, noiseLimit + maxFeatures - selected.length));
  }
  if (selected.length < maxFeatures) {
    selected.push(...quiet.slice(quietLimit, quietLimit + maxFeatures - selected.length));
  }
  return selected.slice(0, maxFeatures).map(({ type, geometry, properties }) => ({
    type, geometry, properties
  }));
}
