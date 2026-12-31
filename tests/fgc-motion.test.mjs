import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  track,
  replay,
  buffered,
  displayTracks,
  stationNetwork,
} from "../www/fgc/motion.js";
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
      { stations: { SQ: { point: bend } } },
      routes,
    )(65),
    bend,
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

test("S2 stays on the displayed line through Can Feu, including holds", () => {
  const routes = displayTracks(net.paths);
  const line = routes.S2A;
  const off = [41.5438, 2.1076];
  assert.ok(line.project(off).error > 100);
  const a = {
    lin: "S2",
    dir: "D",
    desti: "PC",
    latitude: off[0],
    longitude: off[1],
  };
  const onRail = (p) => assert.ok(line.project(p).error < 0.01);
  onRail(replay(a, net, routes)(0));
  const sample = (point, time, station) => ({
    point,
    time,
    station,
    direction: "D",
    destination: "PC",
  });
  a.motion_samples = [
    sample(net.stations.PJ.point, 0, "PJ"),
    sample(off, 60),
    sample(net.stations.CF.point, 120, "CF"),
  ];
  const move = buffered(a, net, routes);
  for (let t = 0; t <= 250; t += 0.25) onRail(move(t));
  assert.ok(line.project(move(90)).s > line.project(move(210)).s);
  a.motion_samples = [sample(off, 0), sample([41.5438, 2.12], 60)];
  onRail(buffered(a, net, routes)(180));
});

test("Every direction matches its visible line at each station", () => {
  const routes = displayTracks(net.paths);
  for (const [id, stop] of Object.entries(net.stations)) {
    for (const lin of stop.lines)
      for (const dir of ["A", "D"]) {
        const move = replay({ lin, dir, estacionat_a: id }, net, routes);
        const line = routes[lin + "A"];
        assert.ok(line.project(move(0)).error < 0.01);
        assert.ok(line.project(stop.point).error < 180);
      }
  }
});

test("Stop at the exact shared station centre in both directions between reports", () => {
  const network = stationNetwork(net),
    routes = displayTracks(network.paths);
  for (const [code, stop] of Object.entries(network.stations)) {
    for (const lin of stop.lines)
      for (const dir of ["A", "D"]) {
        const route = routes[lin + dir],
          p = route.project(stop.point);
        assert.ok(p.error < 0.01, code + lin);
        if (!["CF", "PJ", "SQ"].includes(code)) continue;
        const sample = (s, time) => ({
          point: route.at(s),
          time,
          direction: dir,
          destination: "test",
        });
        const move = buffered(
          {
            lin,
            dir,
            desti: "test",
            motion_samples: [sample(p.s - 200, 0), sample(p.s + 200, 60)],
          },
          network,
          routes,
        );
        for (const second of [117, 120, 123])
          assert.ok(Math.abs(route.project(move(second)).s - p.s) < 0.01);
        assert.ok(route.project(move(110)).s < p.s);
        assert.ok(route.project(move(130)).s > p.s);
      }
  }
});
