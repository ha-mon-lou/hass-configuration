"""Generate www/fgc/network.json from the official FGC google_transit.zip."""

import csv
from io import TextIOWrapper
import json
from pathlib import Path
import sys
from zipfile import ZipFile

LINES = ("S1", "S2", "L6", "L7", "L12")


def build(feed):
    def rows(name):
        with feed.open(name + ".txt") as raw:
            yield from csv.DictReader(TextIOWrapper(raw, encoding="utf-8-sig"))

    trips = {t["trip_id"]: t["route_id"] for t in rows("trips") if t["route_id"] in LINES}
    shapes = {}
    for trip in rows("trips"):
        line = trips.get(trip["trip_id"])
        if line:
            shape = trip["shape_id"]
            # In FGC's Barcelona–Vallès feed 1xxxxx is outbound, 2xxxxx inbound.
            direction = {"1": "A", "2": "D"}[shape[0]]
            shapes[shape] = line + direction
    assert len(shapes) == len(set(shapes.values())) == 2 * len(LINES)
    paths = {key: [] for key in shapes.values()}
    for p in rows("shapes"):
        if key := shapes.get(p["shape_id"]):
            paths[key].append((int(p["shape_pt_sequence"]), float(p["shape_pt_lat"]),
                               float(p["shape_pt_lon"])))
    stops = {s["stop_id"]: s for s in rows("stops")}
    stations = {}
    for visit in rows("stop_times"):
        if line := trips.get(visit["trip_id"]):
            stop = stops[visit["stop_id"]]
            code = stop["parent_station"] or stop["stop_id"]
            stations.setdefault(code, set()).add(line)
    return {
        "paths": {k: [[y, x] for _, y, x in sorted(v)] for k, v in paths.items()},
        "stations": {
            code: dict(name=stops[code]["stop_name"], lines=sorted(lines),
                       point=[float(stops[code]["stop_lat"]), float(stops[code]["stop_lon"])])
            for code, lines in sorted(stations.items())
        },
    }


if __name__ == "__main__":
    with ZipFile(sys.argv[1]) as archive:
        network = build(archive)
    Path("www/fgc/network.json").write_text(
        json.dumps(network, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
