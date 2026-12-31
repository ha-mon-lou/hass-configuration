import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { track, replay, buffered } from "../www/fgc/motion.js";
const net = JSON.parse(
  readFileSync(new URL("../www/fgc/network.json", import.meta.url)),
);
test("One point per station and bidirectional GTFS tracks", () => {
  assert.equal(Object.keys(net.stations).length, 37);
  for (const s of Object.values(net.stations)) {
    for (const line of s.lines)
      for (const dir of ["A", "D"]) {
        const d = track(net.paths[line + dir]).project(s.point).error;
        assert.ok(d < 180, s.name + " " + line + dir + " " + d);
      }
  }
});
test("Follow a bend, stop at destination and reject stale or reversed segments", () => {
  const start = [41, 2],
    bend = [41.001, 2],
    end = [41.001, 2.001];
  const routes = { S2A: track([start, bend, end]) };
  const a = {
    lin: "S2",
    dir: "A",
    desti: "PN",
    latitude: end[0],
    longitude: end[1],
    previous_sample: {
      direction: "A",
      destination: "PN",
      point: start,
      time: 30,
    },
    sample_time: 60,
    sample_interval: 30,
  };
  const move = replay(a, net, routes);
  assert.deepEqual(move(60), start);
  assert.equal(move(75)[1], 2);
  assert.deepEqual(move(100), end);
  assert.deepEqual(replay({ ...a, sample_time: 120 }, net, routes)(120), end);
  assert.deepEqual(replay({ ...a, desti: "PC" }, net, routes)(60), end);
  assert.deepEqual(
    replay(
      {
        ...a,
        estacionat_a: "SQ",
        previous_sample: { ...a.previous_sample, station: "SQ" },
      },
      net,
      routes,
    )(65),
    net.stations.SQ.point,
  );
});

test("A 1726 m update is played over its timeline, even when the next point arrives", () => {
  const a = { lin: "S2", dir: "A", desti: "PN" };
  const start = [41, 2],
    end = [41.01554, 2],
    last = [41.019, 2];
  const routes = { S2A: track([start, end, last]) };
  const sample = (point, time) => ({
    point,
    time,
    direction: "A",
    destination: "PN",
  });
  a.motion_samples = [sample(start, 0), sample(end, 90)];
  const first = buffered(a, net, routes);
  assert.deepEqual(first(90), start);
  assert.ok(first(135)[0] > 41.007 && first(135)[0] < 41.008);
  a.motion_samples.push(sample(last, 120));
  const second = buffered(a, net, routes);
  assert.deepEqual(first(135), second(135));
  assert.deepEqual(second(180), end);
  assert.deepEqual(second(260), last);
  a.motion_samples = [sample(start, 0), sample(end, 30)];
  const quick = buffered(a, net, routes);
  assert.ok(quick(105)[0] > 41.007 && quick(105)[0] < 41.008);
});

test("Late positions resume from the stationary marker after 104 or 120 seconds", () => {
  const start = [41, 2],
    end = [41.02, 2],
    routes = { S2A: track([start, end]) };
  for (const gap of [104, 120, 150]) {
    const samples = [
      { point: start, time: 0 },
      { point: end, time: gap },
    ].map((s) => ({ ...s, direction: "A", destination: "PN" }));
    const move = buffered(
      { lin: "S2", dir: "A", desti: "PN", motion_samples: samples },
      net,
      routes,
    );
    assert.deepEqual(move(gap), start);
    assert.ok(Math.abs(move(gap + 45)[0] - 41.01) < 0.00001);
    assert.deepEqual(move(gap + 90), end);
  }
});
