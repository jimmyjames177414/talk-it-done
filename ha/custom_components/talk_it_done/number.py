"""How long voice stays on, and how long a pause in a request may be."""

from homeassistant.components.number import NumberMode, RestoreNumber
from homeassistant.const import UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import TalkItDoneEntry
from .entity import TalkItDoneEntity


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add both."""
    async_add_entities([VoiceMinutes(entry, "voice_minutes"), Pause(entry, "pause")])


class VoiceMinutes(TalkItDoneEntity, RestoreNumber):
    """Voice switches itself off after this long. 0 keeps it on until someone switches it off."""

    _attr_native_min_value = 0
    _attr_native_max_value = 1440
    _attr_native_step = 15
    _attr_mode = NumberMode.BOX
    _attr_native_unit_of_measurement = UnitOfTime.MINUTES

    async def async_added_to_hass(self) -> None:
        """Restore it."""
        await super().async_added_to_hass()
        if (last := await self.async_get_last_number_data()) and last.native_value is not None:
            self.desk.minutes = int(last.native_value)

    @property
    def native_value(self) -> int:
        """Minutes."""
        return self.desk.minutes

    async def async_set_native_value(self, value: float) -> None:
        """Change it, and restart the timer if voice is on."""
        self.desk.minutes = int(value)
        if self.desk.enabled:
            await self.desk.async_voice(True)
        self.desk.changed()


class Pause(TalkItDoneEntity, RestoreNumber):
    """A spoken request ends after this much silence."""

    _attr_native_min_value = 0.7
    _attr_native_max_value = 5
    _attr_native_step = 0.1
    _attr_mode = NumberMode.BOX
    _attr_native_unit_of_measurement = UnitOfTime.SECONDS

    async def async_added_to_hass(self) -> None:
        """Restore it."""
        await super().async_added_to_hass()
        if (last := await self.async_get_last_number_data()) and last.native_value is not None:
            self.desk.pause = last.native_value

    @property
    def native_value(self) -> float:
        """Seconds."""
        return self.desk.pause

    async def async_set_native_value(self, value: float) -> None:
        """Change it, from the next request on."""
        self.desk.pause = value
        self.desk.changed()
