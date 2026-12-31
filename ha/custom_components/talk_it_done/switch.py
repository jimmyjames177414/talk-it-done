"""The main voice switch, its hours, quiet hours, and announcements for every session."""

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.const import STATE_ON
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from . import TalkItDoneEntry
from .entity import TalkItDoneEntity


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add the switches."""
    async_add_entities([VoiceSwitch(entry, "voice"), SettingSwitch(entry, "voice_hours", "clock"), SettingSwitch(entry, "quiet_hours", "quiet"), SettingSwitch(entry, "every_session", "everySession")])


class VoiceSwitch(TalkItDoneEntity, SwitchEntity):
    """Off: nothing is sent and nothing is spoken. After a restart it is off until desk.py has looked at the clock."""

    @property
    def is_on(self) -> bool:
        """Is voice on?"""
        return self.desk.enabled

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """When it goes off by itself, for the dashboard."""
        return {"until": self.desk.until}

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Allow voice."""
        await self.desk.async_by_hand(True)

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Stop voice at once."""
        await self.desk.async_by_hand(False)


class SettingSwitch(TalkItDoneEntity, SwitchEntity, RestoreEntity):
    """A setting that is on or off."""

    def __init__(self, entry: TalkItDoneEntry, key: str, setting: str) -> None:
        """Remember which setting."""
        super().__init__(entry, key)
        self._setting = setting

    async def async_added_to_hass(self) -> None:
        """Restore it."""
        await super().async_added_to_hass()
        if last := await self.async_get_last_state():
            self.desk.settings[self._setting] = last.state == STATE_ON

    @property
    def is_on(self) -> bool:
        """The setting."""
        return self.desk.settings[self._setting]

    async def async_turn_on(self, **kwargs: Any) -> None:
        """Set it."""
        await self.desk.async_set(**{self._setting: True})

    async def async_turn_off(self, **kwargs: Any) -> None:
        """Clear it."""
        await self.desk.async_set(**{self._setting: False})
