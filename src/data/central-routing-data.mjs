export function snapshotCoversRoute(snapshot, line) {
  const { coverage, features } = snapshot ?? {};
  return coverage && Array.isArray(features) && features.length > 0 &&
    Array.isArray(line) && line.length >= 2 && line.every(point => {
      if (!Array.isArray(point)) return false;
      const [lon,lat] = point;
      return Number.isFinite(lat) && Number.isFinite(lon) &&
        lat>=coverage.south && lat<=coverage.north && lon>=coverage.west && lon<=coverage.east;
    });
}

export async function fetchCentralRoutingData(base, signal) {
  for (const prefix of ['', 'public/']) {
    try {
      const response = await fetch(new URL(prefix+'data/krasnodar-central-routing.json',base),{signal});
      if (!response.ok) continue;
      return await response.json();
    } catch (error) {
      if (signal.aborted) throw error;
    }
  }
  return null;
}
