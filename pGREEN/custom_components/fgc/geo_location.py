"""Temporary map markers for FGC trains."""

import asyncio
from datetime import timedelta
import logging
from time import time

from aiohttp import ClientError

from homeassistant.components.geo_location import GeolocationEvent
from homeassistant.const import EVENT_HOMEASSISTANT_STOP, UnitOfLength
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.util.location import distance

from .coordinator import fetch

_LOGGER = logging.getLogger(__name__)


DESTINATIONS = {
    "PC": "BCN",
    "PN": "SAB",
    "NA": "TER",
    "SR": "SAR",
    "TB": "TIB",
    "RE": "REI",
}


class TrainMarker(GeolocationEvent):
    """Use transient entities so retired trains leave no registry entries."""

    _attr_should_poll = False
    _attr_icon = "mdi:train"
    _attr_unit_of_measurement = UnitOfLength.KILOMETERS
    _attr_attribution = "FGC · Geotren (CC BY 4.0)"

    def __init__(self, train, home, interval=60):
        self.interval = interval
        self.history = []
        self.entity_id = f"geo_location.fgc_{train.line.lower()}_{train.unit.lower()}"
        self._attr_source = f"fgc_{train.line.lower()}"
        self.apply(train, home)

    def apply(self, train, home):
        """Keep the same marker when a unit moves or changes direction."""
        destination = train.attributes["desti"] or "?"
        label = DESTINATIONS.get(destination)
        self._attr_name = f"{label or destination} · {train.line} · {train.unit}"
        self._attr_entity_picture = f"/local/fgc/{label}.svg" if label else None
        self._attr_latitude = train.lat
        self._attr_longitude = train.lon
        self._attr_distance = distance(*home, train.lat, train.lon) / 1000
        # Keep the last pair on the entity so a newly opened card can join mid-trip.
        stamp = round(time(), 3)
        sample = {
            "time": stamp,
            "point": [train.lat, train.lon],
            "station": train.attributes["estacionat_a"],
            "direction": train.attributes["dir"],
            "destination": destination,
        }
        self._attr_extra_state_attributes = {
            **train.attributes,
            "sample_time": stamp,
            "last_poll_ok": stamp,
            "poll_failures": 0,
            "sample_interval": self.interval,
            "previous_sample": self.history[-1] if self.history else None,
            "motion_samples": [*self.history, sample],
        }
        self.history = [*self.history[-4:], sample]


    def report_poll(self, stamp, failures, train=None):
        """Refresh connectivity without advancing the playback clock."""
        attrs = dict(self._attr_extra_state_attributes)
        attrs["poll_failures"] = failures
        if not failures:
            attrs["last_poll_ok"] = stamp
            attrs.update(train.attributes)
        self._attr_extra_state_attributes = attrs
        self.async_write_ha_state()


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    """Poll independently of the number of active markers."""
    if discovery_info is None:
        return
    session = async_get_clientsession(hass)
    markers = {}
    last_snapshot = None
    failures = 0
    lock = asyncio.Lock()

    async def refresh(now=None):
        nonlocal failures, last_snapshot
        if lock.locked():
            return
        async with lock:
            try:
                trains = await fetch(session, discovery_info["lines"])
            except (ClientError, TimeoutError, ValueError) as err:
                failures += 1
                if failures == 1:
                    _LOGGER.warning("Geotren unavailable: %s", err)
                if failures < 3:
                    for marker in markers.values():
                        marker.report_poll(time(), failures)
                    return
                trains = {}
            else:
                if failures:
                    _LOGGER.info("Geotren connection restored")
                failures = 0

            # Geotren can serve the same positions across several polls.
            # Compare the complete fleet so a real station dwell is retained.
            snapshot = {
                key: (t.lat, t.lon, t.attributes["dir"], t.attributes["desti"],
                      t.attributes["estacionat_a"])
                for key, t in trains.items()
            }
            if snapshot == last_snapshot:
                stamp = round(time(), 3)
                for key, marker in markers.items():
                    marker.report_poll(stamp, 0, trains[key])
                return
            last_snapshot = snapshot

            for key in markers.keys() - trains.keys():
                await markers.pop(key).async_remove()

            home = (hass.config.latitude, hass.config.longitude)
            new = []
            for key, train in trains.items():
                if key in markers:
                    marker = markers[key]
                    marker.apply(train, home)
                    marker.async_write_ha_state()
                else:
                    markers[key] = TrainMarker(train, home, discovery_info["scan_interval"])
                    new.append(markers[key])
            if new:
                async_add_entities(new)

    cancel = async_track_time_interval(
        hass, refresh, timedelta(seconds=discovery_info["scan_interval"])
    )
    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, lambda event: cancel())
    await refresh()
