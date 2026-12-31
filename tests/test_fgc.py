"""Run from the repository root with Home Assistant installed."""

from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from homeassistant import loader
from homeassistant.helpers import entity_registry
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant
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
                ROW, estacionat_a=None, geo_point_2d={"lat": 41.51149, "lon": 2.095}
            )
            with (
                patch.object(platform, "async_get_clientsession"),
                patch.object(platform, "fetch") as fetch,
                patch.object(platform, "async_track_time_interval") as timer,
            ):
                fetch.return_value = snapshot(ROW)
                self.assertTrue(
                    await async_setup_component(
                        hass, "fgc", {"fgc": {"lines": ["S2"], "scan_interval": 60}}
                    )
                )
                await hass.async_block_till_done()
                key = "geo_location.fgc_s2_1f2cc5fd0372"
                state = hass.states.get(key)
                self.assertIsNotNone(state)
                self.assertEqual(state.attributes["source"], "fgc_s2")
                self.assertEqual(state.attributes["estacionat_a"], "SQ")
                refresh = timer.call_args.args[1]
                fetch.return_value = snapshot(moved)
                await refresh()
                self.assertAlmostEqual(
                    hass.states.get(key).attributes["latitude"], 41.51149
                )
                fetch.side_effect = TimeoutError()
                await refresh()
                self.assertIsNotNone(hass.states.get(key))
                await refresh()
                await refresh()
                self.assertIsNone(hass.states.get(key))
                fetch.side_effect = None
                await refresh()
                await hass.async_block_till_done()
                self.assertIsNotNone(hass.states.get(key))
                fetch.return_value = snapshot()
                await refresh()
                self.assertIsNone(hass.states.get(key))
