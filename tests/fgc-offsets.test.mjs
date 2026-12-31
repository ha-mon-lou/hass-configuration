import test from "node:test";
import assert from "node:assert/strict";
import { stationOffsets } from "../www/fgc/offsets.js";
const train = (id, lat = 41.542522966) => ({ id, lat, lng: 2.100463866 });
test("Opposite directions retain separate, stable buttons until departure", () => {
  const a = train("sab"),
    b = train("bcn", 41.5425229660001);
  const offsets = stationOffsets([a, b], 26);
  assert.deepEqual(offsets, stationOffsets([b, a], 26));
  assert.deepEqual(offsets.get("bcn"), [0, -23]);
  assert.deepEqual(offsets.get("sab"), [0, 23]);
  assert.equal(stationOffsets([a, train("bcn", 41.543)], 26).size, 0);
  assert.equal(stationOffsets([a], 22).size, 0);
});
test("Interchanges leave room for every button and the central station", () => {
  for (const size of [22, 26])
    for (let n = 2; n <= 12; n++) {
      const offsets = stationOffsets(
        Array.from({ length: n }, (_, i) => train(String(i))),
        size,
      );
      assert.equal(offsets.size, n);
      for (const [id, [x, y]] of offsets) {
        assert.ok(Math.hypot(x, y) > size / 2 + 6);
        for (const [other, [u, v]] of offsets)
          if (id !== other) assert.ok(Math.hypot(x - u, y - v) > size + 2);
      }
    }
});
