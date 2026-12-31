"""Is the PC there, and what are the sessions doing?"""

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.util import dt as dt_util

from . import TalkItDoneEntry
from .entity import TalkItDoneEntity


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add the sensor."""
    async_add_entities([DeskSensor(entry, "pc")])


class DeskSensor(TalkItDoneEntity, SensorEntity):
    """Its attributes feed the dashboard and are never written to the history database."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_entity_category = EntityCategory.DIAGNOSTIC  # a sensor may not be CONFIG
    _attr_options = ["connected", "offline", "session_list_stale"]
    _unrecorded_attributes = frozenset({"sessions", "recent"})

    @property
    def native_value(self) -> str:
        """The connection."""
        if not self.desk.online:
            return "offline"
        return "connected" if self.desk.state.get("fresh", True) else "session_list_stale"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """The sessions, and the last few requests and answers."""
        if not self.desk.online:
            return {"sessions": [], "recent": []}
        chosen = self.desk.state.get("selected")
        return {
            "sessions": [{**{k: s[k] for k in ("name", "state", "voice", "held")}, "selected": s["id"] == chosen} for s in self.desk.state.get("sessions", [])],
            "recent": [
                {"at": dt_util.as_local(dt_util.utc_from_timestamp(r["at"] / 1000)).strftime("%H:%M"), "you": r.get("you"), "desk": r.get("desk")}
                for r in self.desk.state.get("recent", [])
            ],
        }
