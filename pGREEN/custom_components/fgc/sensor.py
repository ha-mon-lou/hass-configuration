"""One diagnostic entity for all Geotren requests."""

from homeassistant.components.sensor import SensorEntity
from homeassistant.core import callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect

from . import DOMAIN


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    if discovery_info is not None:
        async_add_entities([ApiStatus()])


class ApiStatus(SensorEntity):
    _attr_name = "FGC Estado API"
    _attr_unique_id = "fgc_estado_api"
    _attr_icon = "mdi:train"
    _attr_should_poll = False

    async def async_added_to_hass(self):
        await super().async_added_to_hass()
        self.async_on_remove(
            async_dispatcher_connect(self.hass, "fgc_poll", self._refresh)
        )
        self._read()

    def _read(self):
        data = self.hass.data[DOMAIN]
        self._attr_native_value = data.get("estado", "iniciando")
        self._attr_extra_state_attributes = dict(data)

    @callback
    def _refresh(self):
        self._read()
        self.async_write_ha_state()
