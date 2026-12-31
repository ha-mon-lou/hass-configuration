// Station coordinates agree to within numerical precision in both directions.
// Group by geographic position so zooming out never merges nearby stations.
export function stationOffsets(trains, diameter) {
  const groups = new Map(),
    offsets = new Map();
  for (const { id, lat, lng } of trains) {
    const key = Math.round(lat * 1e5) + ":" + Math.round(lng * 1e5);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  }
  for (const ids of groups.values()) {
    const n = ids.length;
    if (n < 2) continue;
    ids.sort();
    const radius = Math.max(
      diameter / 2 + 10,
      (diameter + 6) / (2 * Math.sin(Math.PI / n)),
    );
    ids.forEach((id, i) => {
      const angle = (2 * Math.PI * i) / n;
      offsets.set(id, [
        Math.round(radius * Math.sin(angle)),
        -Math.round(radius * Math.cos(angle)),
      ]);
    });
  }
  return offsets;
}
