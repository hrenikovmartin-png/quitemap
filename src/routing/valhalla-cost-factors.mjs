const NOISE_FACTORS = {
  motorway: 4.0, motorway_link: 3.5, trunk: 3.6, trunk_link: 3.1,
  primary: 3.0, primary_link: 2.6, secondary: 2.3, secondary_link: 2.0,
  tertiary: 1.7, tertiary_link: 1.5, unclassified: 1.25, residential: 1.2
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
export function buildValhallaCostFactors(features, { maxFeatures = 70, maxPoints = 80 } = {}) {
  if (!Array.isArray(features) || !Number.isInteger(maxFeatures) || maxFeatures < 1 ||
      !Number.isInteger(maxPoints) || maxPoints < 2) return [];

  const candidates = [];
  for (const feature of features) {
    if (!Array.isArray(feature?.geometry) || feature.geometry.length < 2) continue;
    const highway = String(feature?.tags?.highway || feature?.highway || '');
    let factor = null;
    if (feature.kind === 'noise') factor = NOISE_FACTORS[highway] ?? null;
    else if (feature.kind === 'quiet-feature') factor = QUIET_FACTORS[feature.category] ?? null;
    if (!Number.isFinite(factor) || factor === 1) continue;

    const clean = feature.geometry.filter(point =>
      Array.isArray(point) && point.length >= 2 &&
      Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])) &&
      Number(point[0]) >= -180 && Number(point[0]) <= 180 &&
      Number(point[1]) >= -90 && Number(point[1]) <= 90
    ).map(point => [Number(point[0]), Number(point[1])]);
    if (clean.length < 2) continue;
    const coordinates = clean.length <= maxPoints ? clean : Array.from(
      { length: maxPoints },
      (_, index) => clean[Math.round(index * (clean.length - 1) / (maxPoints - 1))]
    );
    candidates.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: { factor },
      priority: feature.kind === 'noise' ? 0 : 1
    });
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.slice(0, maxFeatures).map(({ type, geometry, properties }) => ({
    type, geometry, properties
  }));
}
