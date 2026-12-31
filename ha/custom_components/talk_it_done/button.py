"""Test the speaker."""

from homeassistant.components.button import ButtonEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import TalkItDoneEntry
from .entity import TalkItDoneEntity


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add the button."""
    async_add_entities([TestButton(entry, "test")])


class TestButton(TalkItDoneEntity, ButtonEntity):
    """Says one sentence on the spare speaker."""

    async def async_press(self) -> None:
        """Speak."""
        await self.desk.async_speak("Talk It Done can speak here.")
