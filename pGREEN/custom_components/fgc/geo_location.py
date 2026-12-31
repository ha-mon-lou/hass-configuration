"""Temporary map markers for FGC trains."""

import asyncio
import logging
from datetime import timedelta
from time import monotonic, time

from aiohttp import ClientError
from homeassistant.components.geo_location import GeolocationEvent
from homeassistant.const import EVENT_HOMEASSISTANT_STOP, UnitOfLength
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.util import dt as dt_util
from homeassistant.util.location import distance

from . import DOMAIN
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


def position(train):
    return (
        train.lat,
        train.lon,
        train.attributes["dir"],
        train.attributes["desti"],
        train.attributes["estacionat_a"],
    )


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
        self.train = train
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
            "sample_interval": self.interval,
            "previous_sample": self.history[-1] if self.history else None,
            "motion_samples": [*self.history, sample],
        }
        self.history = [*self.history[-4:], sample]


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    """Poll independently of the number of active markers."""
    if discovery_info is None:
        return
    session = async_get_clientsession(hass)
    markers = {}
    diagnostics = hass.data[DOMAIN]
    last_snapshot = None
    failures = 0
    lock = asyncio.Lock()

    control = discovery_info.get("control")

    def enabled():
        return not control or hass.states.is_state(control, "Activo")

    async def pause():
        nonlocal failures, last_snapshot
        failures = 0
        last_snapshot = None
        diagnostics.update(
            estado="apagado", trenes_activos=0, fallos_consecutivos=0, error=None
        )
        async_dispatcher_send(hass, "fgc_poll")
        for marker in list(markers.values()):
            await marker.async_remove()
        markers.clear()

    async def refresh(now=None):
        nonlocal failures, last_snapshot
        if not enabled() or lock.locked():
            return
        async with lock:
            started = monotonic()
            report = {
                "intervalo_s": discovery_info["scan_interval"],
                "http_status": None,
            }
            try:
                trains = await fetch(session, discovery_info["lines"], report)
            except (ClientError, TimeoutError, ValueError) as err:
                failures += 1
                if failures == 1:
                    _LOGGER.warning("Geotren unavailable: %s", err)
                report["estado"] = "limite" if report["http_status"] == 429 else "error"
                report["error"] = type(err).__name__
                if failures < 3:
                    return
                trains = {}
            else:
                if failures:
                    _LOGGER.info("Geotren connection restored")
                failures = 0
                report.update(estado="ok", error=None, trenes_activos=len(trains))
                snapshot = {key: position(t) for key, t in trains.items()}
                if snapshot != last_snapshot:
                    report["ultima_actualizacion"] = dt_util.now().isoformat()
                    last_snapshot = snapshot
            finally:
                report["ultima_consulta"] = dt_util.now().isoformat()
                report["latencia_ms"] = round((monotonic() - started) * 1000)
                report["fallos_consecutivos"] = failures
                if report.get("estado") == "ok":
                    report["ultima_consulta_ok"] = report["ultima_consulta"]
                diagnostics.update(report)
                async_dispatcher_send(hass, "fgc_poll")

            if not enabled():
                return
            for key in markers.keys() - trains.keys():
                await markers.pop(key).async_remove()

            home = (hass.config.latitude, hass.config.longitude)
            new = []
            for key, train in trains.items():
                if key in markers:
                    marker = markers[key]
                    if marker.train == train:
                        continue
                    if position(marker.train) == position(train):
                        marker.train = train
                        marker._attr_extra_state_attributes = {
                            **marker.extra_state_attributes,
                            **train.attributes,
                        }
                    else:
                        marker.apply(train, home)
                    marker.async_write_ha_state()
                else:
                    markers[key] = TrainMarker(
                        train, home, discovery_info["scan_interval"]
                    )
                    new.append(markers[key])
            if new:
                async_add_entities(new)

    cancel = None

    async def switch(event=None):
        nonlocal cancel
        if enabled():
            if cancel is None:
                cancel = async_track_time_interval(
                    hass, refresh, timedelta(seconds=discovery_info["scan_interval"])
                )
                await refresh()
        else:
            if cancel is not None:
                cancel()
                cancel = None
            async with lock:
                if not enabled():
                    await pause()

    unsubscribe = (
        async_track_state_change_event(hass, [control], switch) if control else None
    )

    async def stop(event):
        if unsubscribe:
            unsubscribe()
        if cancel:
            cancel()

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, stop)
    await switch()
