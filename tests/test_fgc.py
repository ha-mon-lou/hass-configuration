"""Run from the repository root with Home Assistant installed."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from homeassistant import loader
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry
from homeassistant.setup import async_setup_component

from pGREEN.custom_components.fgc.coordinator import parse

ROW = {
    "lin": "S2",
    "ut": "1f2cc5fd0372",
    "desti": "PC",
    "estacionat_a": "SQ",
    "en_hora": "True",
    "geo_point_2d": {"lat": 41.5303745, "lon": 2.0890079},
}


def snapshot(*rows):
    return parse({"results": list(rows), "total_count": len(rows)}, ["S2"])


class TestFGC(unittest.IsolatedAsyncioTestCase):
    def test_invalid(self):
        for response in (None, {}, {"results": [], "total_count": 1}):
            with self.assertRaises(ValueError):
                parse(response, ["S2"])
        self.assertEqual(
            len(snapshot(ROW, ROW, dict(ROW, geo_point_2d=None), dict(ROW, lin="S1"))),
            1,
        )
        self.assertEqual(snapshot(), {})

    async def test_map(self):
        with tempfile.TemporaryDirectory() as directory:
            components = Path(directory) / "custom_components"
            components.mkdir()
            (components / "fgc").symlink_to(
                Path("pGREEN/custom_components/fgc").resolve()
            )
            hass = HomeAssistant(directory)
            hass.config.skip_pip = True
            loader.async_setup(hass)
            hass.config_entries = ConfigEntries(hass, {})
            await hass.config_entries.async_initialize()
            await entity_registry.async_get(hass).async_load()
            self.addAsyncCleanup(hass.async_stop, force=True)
            integration = await loader.async_get_integration(hass, "fgc")
            platform = await integration.async_get_platform("geo_location")
            moved = dict(
                ROW,
                desti="PN",
                estacionat_a=None,
                geo_point_2d={"lat": 41.51149, "lon": 2.095},
            )
            with (
                patch.object(platform, "async_get_clientsession"),
                patch.object(platform, "fetch") as fetch,
                patch.object(platform, "async_track_time_interval") as timer,
            ):
                control = "input_select.fgc_consultas"
                hass.states.async_set(control, "Activo")
                fetch.return_value = snapshot(ROW)
                self.assertTrue(
                    await async_setup_component(
                        hass,
                        "fgc",
                        {
                            "fgc": {
                                "lines": ["S2"],
                                "scan_interval": 60,
                                "control": control,
                            }
                        },
                    )
                )
                await hass.async_block_till_done()
                key = "geo_location.fgc_s2_1f2cc5fd0372"
                state = hass.states.get(key)
                self.assertIsNotNone(state)
                self.assertEqual(state.attributes["source"], "fgc_s2")
                self.assertEqual(state.attributes["estacionat_a"], "SQ")
                self.assertEqual(state.name, "BCN · S2 · 1f2cc5fd0372")
                self.assertEqual(
                    state.attributes["entity_picture"], "/local/fgc/BCN.svg"
                )
                refresh = timer.call_args.args[1]
                fetch.return_value = snapshot(moved)
                await refresh()
                self.assertAlmostEqual(
                    hass.states.get(key).attributes["latitude"], 41.51149
                )
                state = hass.states.get(key)
                self.assertEqual(state.attributes["previous_sample"]["station"], "SQ")
                self.assertEqual(state.attributes["sample_interval"], 60)
                self.assertEqual(state.name, "SAB · S2 · 1f2cc5fd0372")
                self.assertEqual(
                    state.attributes["entity_picture"], "/local/fgc/SAB.svg"
                )
                samples = state.attributes["motion_samples"]
                self.assertEqual(len(samples), 2)
                await refresh()
                self.assertEqual(
                    hass.states.get(key).attributes["motion_samples"], samples
                )
                self.assertIs(hass.states.get(key), state)
                api = "sensor.fgc_estado_api"
                await hass.async_block_till_done()
                self.assertEqual(hass.states.get(api).state, "ok")
                self.assertEqual(hass.states.get(api).attributes["trenes_activos"], 1)
                other = dict(ROW, ut="112233")
                fetch.return_value = snapshot(moved, other)
                await refresh()
                await hass.async_block_till_done()
                self.assertIs(hass.states.get(key), state)
                other_id = "geo_location.fgc_s2_112233"
                self.assertIsNotNone(hass.states.get(other_id))
                fetch.return_value = snapshot(
                    moved, dict(other, geo_point_2d=moved["geo_point_2d"])
                )
                await refresh()
                await hass.async_block_till_done()
                self.assertIs(hass.states.get(key), state)
                self.assertEqual(
                    hass.states.get(other_id).attributes["latitude"], 41.51149
                )
                attrs = hass.states.get(api).attributes
                self.assertEqual(attrs["trenes_activos"], 2)
                fetch.side_effect = TimeoutError()
                await refresh()
                await hass.async_block_till_done()
                self.assertIs(hass.states.get(key), state)
                self.assertEqual(hass.states.get(api).state, "error")
                self.assertEqual(
                    hass.states.get(api).attributes["fallos_consecutivos"], 1
                )
                self.assertEqual(
                    hass.states.get(api).attributes["ultima_consulta_ok"],
                    attrs["ultima_consulta_ok"],
                )
                await refresh()
                await refresh()
                self.assertIsNone(hass.states.get(key))
                fetch.side_effect = None
                await refresh()
                await hass.async_block_till_done()
                self.assertIsNotNone(hass.states.get(key))
                count = fetch.await_count
                hass.states.async_set(control, "Apagado")
                await hass.async_block_till_done()
                self.assertEqual(hass.states.get(api).state, "apagado")
                self.assertIsNone(hass.states.get(key))
                await refresh()
                self.assertEqual(fetch.await_count, count)
                hass.states.async_set(control, "Activo")
                await hass.async_block_till_done()
                self.assertEqual(fetch.await_count, count + 1)
                self.assertIsNotNone(hass.states.get(key))
                fetch.return_value = snapshot()
                await refresh()
                self.assertIsNone(hass.states.get(key))

    async def test_quota(self):
        from unittest.mock import AsyncMock, MagicMock

        from pGREEN.custom_components.fgc.coordinator import fetch

        session = MagicMock()
        response = session.get.return_value.__aenter__.return_value
        response.status = 200
        response.raise_for_status = MagicMock()
        response.headers = {
            "X-RateLimit-Limit": "5000",
            "X-RateLimit-Remaining": "4312",
        }
        response.json = AsyncMock(return_value={"total_count": 1, "results": [ROW]})
        report = {}
        await fetch(session, ["S1", "S2"], report)
        session.get.assert_called_once()
        self.assertEqual(report["peticiones_restantes"], 4312)
        self.assertEqual(report["peticiones_limite"], 5000)

    def test_network(self):
        from xml.etree import ElementTree

        import yaml

        from pGREEN.custom_components.fgc.geo_location import TrainMarker

        package = yaml.safe_load(
            Path("pGREEN/myPackages/transporte/fgc.yaml").read_text()
        )
        view = yaml.safe_load(
            Path("pGREEN/myDashboards/laboratorio/views/fgc.yaml").read_text()
        )
        lines = package["fgc"]["lines"]
        self.assertEqual(set(lines), {"S1", "S2", "L6", "L7", "L12"})
        self.assertCountEqual(
            view["cards"][0]["geo_location_sources"],
            [f"fgc_{line.lower()}" for line in lines],
        )
        routes = [
            ("S1", "NA", "TER"),
            ("S2", "PN", "SAB"),
            ("L6", "SR", "SAR"),
            ("L7", "TB", "TIB"),
            ("L12", "RE", "REI"),
            ("S2", "PC", "BCN"),
            ("S2", "PC", "BCN"),
        ]
        rows = [
            dict(ROW, lin=line, desti=code, ut=f"1f2cc{i}fd0273")
            for i, (line, code, _) in enumerate(routes)
        ]
        trains = parse({"total_count": len(rows), "results": rows}, lines)
        names = set()
        for row, (_, _, label) in zip(rows, routes, strict=True):
            marker = TrainMarker(trains[row["lin"], row["ut"]], (41.5, 2.1))
            names.add(marker.name)
            self.assertEqual(marker.entity_picture, f"/local/fgc/{label}.svg")
            root = ElementTree.parse(f"www/fgc/{label}.svg").getroot()
            self.assertEqual(root.find("{*}text").text, label)
        self.assertEqual(len(names), len(rows))
