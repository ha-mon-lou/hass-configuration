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

// Both directions follow exactly the polyline drawn on the map.
export function displayTracks(paths) {
  const routes = {};
  for (const [key, points] of Object.entries(paths)) {
    if (!key.endsWith("A")) continue;
    routes[key] = track(points);
    routes[key.slice(0, -1) + "D"] = track([...points].reverse());
  }
  return routes;
}

export function snap(route, point) {
  return route ? route.at(route.project(point).s) : point;
}

// Use a single visible station coordinate for all lines sharing a platform.
export function stationNetwork(network) {
  const paths = { ...network.paths };
  for (const [key, points] of Object.entries(paths)) {
    if (!key.endsWith("A")) continue;
    const line = key.slice(0, -1);
    const route = track(points);
    const stops = Object.values(network.stations)
      .filter((s) => s.lines.includes(line))
      .map((s) => ({ point: s.point, s: route.project(s.point).s }))
      .sort((a, b) => a.s - b.s);
    // Replace nearby vertices rather than making a detour and backtracking.
    const vertices = points
      .map((point) => ({ point, s: route.project(point).s }))
      .filter((v) => stops.every((stop) => Math.abs(stop.s - v.s) > 85));
    paths[key] = [...vertices, ...stops]
      .sort((a, b) => a.s - b.s)
      .map((v) => v.point);
  }
  return { ...network, paths };
}

const stopsByTrack = new WeakMap();
function stationDistances(route, network, line) {
  if (!stopsByTrack.has(route)) {
    stopsByTrack.set(
      route,
      Object.values(network.stations)
        .filter((stop) => stop.lines?.includes(line))
        .map((stop) => route.project(stop.point))
        .filter((p) => p.error < 1)
        .map((p) => p.s)
        .sort((a, b) => a - b),
    );
  }
  return stopsByTrack.get(route);
}

export function replay(a, network, tracks) {
  const prev = a.previous_sample;
  const route = tracks[a.lin + a.dir];
  const end = network.stations[a.estacionat_a]?.point ?? [
    a.latitude,
    a.longitude,
  ];
  const fixed = snap(route, end);
  const hold = () => fixed;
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
  const origin = network.stations[prev.station]?.point ?? prev.point;
  const from = route.project(origin),
    to = route.project(end);
  const delta = to.s - from.s;
  if (
    Math.max(from.error, to.error) > 180 ||
    delta < 0 ||
    delta > Math.max(60, dt) * 45 + 100
  )
    return hold;
  if (delta < 0.01) return hold;
  const stops = stationDistances(route, network, a.lin);
  const middle = stops.filter((s) => s > from.s + 0.01 && s < to.s - 0.01);
  const departure =
    !!prev.station || stops.some((s) => Math.abs(s - from.s) < 0.01);
  const arrival =
    !!a.estacionat_a || stops.some((s) => Math.abs(s - to.s) < 0.01);
  const weight = middle.length + (departure ? 0.5 : 0) + (arrival ? 0.5 : 0);
  const dwell = Math.min(
    8 / Math.min(a.sample_interval, DELAY),
    0.35 / Math.max(1, weight),
  );
  const travel = 1 - weight * dwell;
  let cursor = departure ? dwell / 2 : 0,
    start = from.s;
  const legs = [...middle, to.s].map((end, i) => {
    const leg = {
      start,
      end,
      begin: cursor,
      duration: (travel * (end - start)) / delta,
      accelerate: i > 0 || departure,
      brake: i < middle.length || arrival,
    };
    cursor += leg.duration + dwell;
    start = end;
    return leg;
  });
  return (now) => {
    const t = clamp((now - a.sample_time) / a.sample_interval);
    for (const leg of legs) {
      if (t <= leg.begin) return route.at(leg.start);
      if (t >= leg.begin + leg.duration) continue;
      let u = (t - leg.begin) / leg.duration;
      if (leg.accelerate && leg.brake) u = u * u * (3 - 2 * u);
      else if (leg.accelerate) u = u * u * (2 - u);
      else if (leg.brake) u = u + u * u - u * u * u;
      return route.at(leg.start + u * (leg.end - leg.start));
    }
    return fixed;
  };
}

// Play received GTFS segments on one timeline, independent of the poll cadence.
export const DELAY = 90;
export function buffered(a, network, tracks) {
  const samples = a.motion_samples;
  if (!samples?.length) return replay(a, network, tracks);
  const route = tracks[a.lin + a.dir];
  const positions = samples.map((s) =>
    snap(route, network.stations[s.station]?.point ?? s.point),
  );
  const segments = samples.slice(1).map((s, i) => {
    const prev = samples[i];
    const dt = s.time - prev.time;
    const valid =
      dt > 0 &&
      dt <= 2 * DELAY + 5 &&
      s.direction === prev.direction &&
      s.destination === prev.destination &&
      s.direction === a.dir &&
      s.destination === a.desti;
    if (!valid) return null;
    const move = replay(
      {
        ...a,
        previous_sample: prev,
        sample_time: s.time,
        sample_interval: dt,
        latitude: s.point[0],
        longitude: s.point[1],
        estacionat_a: s.station,
      },
      network,
      tracks,
    );
    // A late arrival finds the marker waiting at the previous endpoint.
    // Play the entire segment from there, finishing on the normal timeline.
    const duration = Math.min(dt, DELAY);
    const start = s.time - duration;
    return {
      end: s.time,
      move: (t) => move(s.time + (Math.max(0, t - start) * dt) / duration),
    };
  });
  // A reversal starts a fresh trajectory. Never replay the old direction.
  const first = segments.lastIndexOf(null) + 1;
  return (now) => {
    const t = now - DELAY;
    if (t <= samples[first].time) return positions[first];
    for (let i = first; i < segments.length; i++) {
      const segment = segments[i];
      if (t <= segment.end) return segment.move(t);
    }
    return positions.at(-1);
  };
}
