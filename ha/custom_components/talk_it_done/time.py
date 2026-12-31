"""When voice goes on and off by itself, and when quiet hours start and end."""

from datetime import time

from homeassistant.components.time import TimeEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.util import dt as dt_util

from . import TalkItDoneEntry
from .entity import TalkItDoneEntity


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add the times."""
    keys = {"voice_from": "voiceFrom", "voice_to": "voiceTo", "quiet_from": "quietFrom", "quiet_to": "quietTo"}
    async_add_entities([SettingTime(entry, key, setting) for key, setting in keys.items()])


class SettingTime(TalkItDoneEntity, TimeEntity, RestoreEntity):
    """One end of the hours."""

    def __init__(self, entry: TalkItDoneEntry, key: str, setting: str) -> None:
        """Remember which end."""
        super().__init__(entry, key)
        self._setting = setting

    async def async_added_to_hass(self) -> None:
        """Restore it."""
        await super().async_added_to_hass()
        if (last := await self.async_get_last_state()) and (value := dt_util.parse_time(last.state)):
            self.desk.settings[self._setting] = value.strftime("%H:%M")

    @property
    def native_value(self) -> time | None:
        """The time."""
        return dt_util.parse_time(self.desk.settings[self._setting])

    async def async_set_value(self, value: time) -> None:
        """Change it."""
        await self.desk.async_set(**{self._setting: value.strftime("%H:%M")})
