"""FGC Geotren, configured in YAML."""

import voluptuous as vol
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import discovery

DOMAIN = "fgc"
CONFIG_SCHEMA = vol.Schema(
    {
        DOMAIN: vol.Schema(
            {
                vol.Optional("control"): cv.entity_id,
                vol.Optional("lines", default=["S2"]): vol.All(
                    cv.ensure_list,
                    [vol.Match(r"^[A-Z][A-Z0-9]{0,7}$")],
                    vol.Length(min=1),
                ),
                vol.Optional("scan_interval", default=60): vol.All(
                    vol.Coerce(int), vol.Range(min=30)
                ),
            }
        )
    },
    extra=vol.ALLOW_EXTRA,
)


async def async_setup(hass, config):
    """Load one platform for all requested lines."""
    hass.data[DOMAIN] = {}
    await discovery.async_load_platform(hass, "sensor", DOMAIN, {}, config)
    await discovery.async_load_platform(
        hass, "geo_location", DOMAIN, config[DOMAIN], config
    )
    return True
