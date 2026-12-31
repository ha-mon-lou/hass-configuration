// Local metric approximation for the Barcelona–Vallès network.
const vector = (a, b) => [(b[0] - a[0]) * 111100, (b[1] - a[1]) * 83400];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (t) => Math.max(0, Math.min(1, t));

export function track(points) {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    lengths.push(
      lengths[i - 1] + Math.hypot(...vector(points[i - 1], points[i])),
    );
  }
  function project(point) {
    let best = { error: Infinity };
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1];
      const [x, y] = vector(start, points[i]);
      const [u, v] = vector(start, point);
      const t = clamp((x * u + y * v) / (x * x + y * y || 1));
      const error = Math.hypot(u - x * t, v - y * t);
      if (error < best.error) {
        best = { error, s: lengths[i - 1] + t * (lengths[i] - lengths[i - 1]) };
      }
    }
    return best;
  }
  function at(s) {
    const i = lengths.findIndex((d) => d >= s);
    if (i < 0) return points.at(-1);
    if (!i) return points[0];
    return mix(
      points[i - 1],
      points[i],
      (s - lengths[i - 1]) / (lengths[i] - lengths[i - 1]),
    );
  }
  return { project, at };
}

export function replay(a, network, tracks) {
  const prev = a.previous_sample;
  const route = tracks[a.lin + a.dir];
  const end = network.stations[a.estacionat_a]?.point ?? [
    a.latitude,
    a.longitude,
  ];
  const hold = () => end;
  const dt = a.sample_time - prev?.time;
  if (
    !route ||
    !prev ||
    prev.direction !== a.dir ||
    prev.destination !== a.desti ||
    !(dt > 0 && dt <= a.sample_interval * 1.6) ||
    (prev.station && prev.station === a.estacionat_a)
  )
    return hold;
  const start = network.stations[prev.station]?.point ?? prev.point;
  const from = route.project(start),
    to = route.project(end);
  const delta = to.s - from.s;
  if (
    Math.max(from.error, to.error) > 180 ||
    delta < 0 ||
    delta > dt * 45 + 100
  )
    return hold;
  // Blend the small offset between platform coordinates and the GTFS shape.
  const p = route.at(from.s),
    q = route.at(to.s);
  return (now) => {
    let t = clamp((now - a.sample_time) / a.sample_interval);
    if (prev.station && a.estacionat_a) t = t * t * (3 - 2 * t);
    else if (prev.station) t *= 2 * t - t * t;
    else if (a.estacionat_a) t = t + t * t - t * t * t;
    const pos = route.at(from.s + t * delta);
    const left = Math.max(0, 1 - (t * delta) / 200);
    const right = Math.max(0, 1 - ((1 - t) * delta) / 200);
    return pos.map(
      (v, i) =>
        v + (start[i] - p[i]) * left * (1 - t) + (end[i] - q[i]) * right * t,
    );
  };
}
