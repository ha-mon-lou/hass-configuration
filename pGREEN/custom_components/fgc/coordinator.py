"""Read complete Geotren snapshots. An empty snapshot is valid."""

import math
import re
from dataclasses import dataclass

URL = (
    "https://dadesobertes.fgc.cat/api/explore/v2.1/catalog/datasets/"
    "posicionament-dels-trens/records"
)


@dataclass(frozen=True)
class Train:
    line: str
    unit: str
    lat: float
    lon: float
    attributes: dict


def parse(payload, lines):
    """Reject partial responses, skip individual unusable positions."""
    rows = payload.get("results") if isinstance(payload, dict) else None
    if not isinstance(rows, list) or payload.get("total_count") != len(rows):
        raise ValueError("Incomplete Geotren response")
    trains = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Invalid train record")
        line, unit = row.get("lin"), row.get("ut")
        point = row.get("geo_point_2d")
        if (
            line not in lines
            or not isinstance(unit, str)
            or not re.fullmatch(r"[a-zA-Z0-9]+", unit)
        ):
            continue
        if not isinstance(point, dict):
            continue
        lat, lon = point.get("lat"), point.get("lon")
        if not all(type(v) in (float, int) and math.isfinite(v) for v in (lat, lon)):
            continue
        # FGC operates in Catalonia. Reject placeholders such as (0, 0).
        if not (40 <= lat <= 43 and 0 <= lon <= 4):
            continue
        attrs = {
            k: row.get(k)
            for k in ("id", "ut", "lin", "dir", "origen", "desti", "estacionat_a")
        }
        attrs["en_hora"] = {"true": True, "false": False}.get(
            str(row.get("en_hora")).lower()
        )
        trains[line, unit] = Train(line, unit, lat, lon, attrs)
    if rows and not trains:
        raise ValueError("No usable Geotren records")
    return trains


async def fetch(session, lines, diagnostics):
    """Fetch all requested lines in one call."""
    where = " OR ".join(f"lin='{line}'" for line in lines)
    async with session.get(
        URL, params={"where": where, "limit": 100}, timeout=15
    ) as response:
        diagnostics["http_status"] = response.status
        for key, header in (
            ("peticiones_limite", "X-RateLimit-Limit"),
            ("peticiones_restantes", "X-RateLimit-Remaining"),
        ):
            value = response.headers.get(header, "")
            diagnostics[key] = int(value) if value.isdecimal() else None
        diagnostics["reinicio_cuota"] = response.headers.get("X-RateLimit-Reset")
        response.raise_for_status()
        return parse(await response.json(), lines)
