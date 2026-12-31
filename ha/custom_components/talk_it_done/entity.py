"""What every Talk It Done entity shares."""

from homeassistant.const import EntityCategory
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.entity import Entity

from . import TalkItDoneEntry
from .const import DOMAIN


class TalkItDoneEntity(Entity):
    """An entity that shows or changes the desk."""

    _attr_has_entity_name = True
    _attr_should_poll = False
    # Home Assistant offers new switches to its own voice assistants. It leaves out entities with a category, so nobody can
    # say "turn on Talk It Done voice" to another assistant.
    _attr_entity_category: EntityCategory | None = EntityCategory.CONFIG

    def __init__(self, entry: TalkItDoneEntry, key: str) -> None:
        """Name it after its key."""
        self.desk = entry.runtime_data
        self._attr_translation_key = key
        self._attr_unique_id = f"{DOMAIN}_{key}"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, DOMAIN)}, name="Talk It Done", entry_type=DeviceEntryType.SERVICE)

    async def async_added_to_hass(self) -> None:
        """Follow the desk."""
        await super().async_added_to_hass()
        self.async_on_remove(self.desk.listen(self.async_write_ha_state))
