"""Talk It Done: talk to the Claude Code sessions running on the PC."""

from homeassistant.components import mqtt
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryNotReady

from .const import CONF_SECRET, PLATFORMS
from .desk import Desk

type TalkItDoneEntry = ConfigEntry[Desk]


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry) -> bool:
    """Connect to the PC through the broker Home Assistant already uses."""
    if not await mqtt.async_wait_for_mqtt_client(hass):
        raise ConfigEntryNotReady("The MQTT integration is not set up")
    desk = entry.runtime_data = Desk(hass, entry.data[CONF_SECRET])
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await desk.async_start()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: TalkItDoneEntry) -> bool:
    """Switch voice off and let go of the broker."""
    if unloaded := await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        await entry.runtime_data.async_stop()
    return unloaded
