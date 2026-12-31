"""What Claude may do, what is announced, which session listens, which speaker is the spare, and which list is read."""

from homeassistant.components.select import SelectEntity
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity

from . import TalkItDoneEntry
from .entity import TalkItDoneEntity

NOBODY = "none"


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add the choices."""
    async_add_entities([
        SettingSelect(entry, "mode", "mode", ["conversation", "supervised", "act"]),
        SettingSelect(entry, "notifications", "notify", ["all", "finished", "attention", "silent"]),
        SessionSelect(entry, "session"),
        SpeakerSelect(entry, "speaker"),
        ListSelect(entry, "requests"),
    ])


class SettingSelect(TalkItDoneEntity, SelectEntity, RestoreEntity):
    """A setting with a few values."""

    def __init__(self, entry: TalkItDoneEntry, key: str, setting: str, options: list[str]) -> None:
        """Remember which setting."""
        super().__init__(entry, key)
        self._setting = setting
        self._attr_options = options

    async def async_added_to_hass(self) -> None:
        """Restore it."""
        await super().async_added_to_hass()
        if (last := await self.async_get_last_state()) and last.state in self.options:
            self.desk.settings[self._setting] = last.state

    @property
    def current_option(self) -> str:
        """The setting."""
        return self.desk.settings[self._setting]

    async def async_select_option(self, option: str) -> None:
        """Change it."""
        await self.desk.async_set(**{self._setting: option})


class SessionSelect(TalkItDoneEntity, SelectEntity):
    """The session that hears the next prompt. The PC holds the choice, by ID."""

    @property
    def _sessions(self) -> list[dict]:
        return self.desk.state.get("sessions", []) if self.desk.online else []

    @property
    def available(self) -> bool:
        """Only with the PC there."""
        return self.desk.online

    @property
    def options(self) -> list[str]:
        """Every running session, by its spoken name."""
        return [s["name"] for s in self._sessions]

    @property
    def current_option(self) -> str | None:
        """The chosen one, if it still runs."""
        return next((s["name"] for s in self._sessions if s["id"] == self.desk.state.get("selected")), None)

    async def async_select_option(self, option: str) -> None:
        """Ask the PC to switch."""
        if session := next((s for s in self._sessions if s["name"] == option), None):
            reply = await self.desk.async_request("dashboard", select=session["id"])
            if not reply["speech"].startswith("Switched"):
                raise HomeAssistantError(reply["speech"])


class SpeakerSelect(TalkItDoneEntity, SelectEntity, RestoreEntity):
    """Speaks what no satellite asked for: a phone's late answer, or a session that needs you."""

    async def async_added_to_hass(self) -> None:
        """Restore it. The speaker itself may load later than this."""
        await super().async_added_to_hass()
        if (last := await self.async_get_last_state()) and last.state.startswith(("assist_satellite.", "notify.")):
            self.desk.speaker = last.state

    @property
    def options(self) -> list[str]:
        """Every satellite, and every speaker that takes a message (the Alexa Devices integration adds those)."""
        found = sorted(self.hass.states.async_entity_ids(("assist_satellite", "notify")))
        return [NOBODY, *found, *([self.desk.speaker] if self.desk.speaker and self.desk.speaker not in found else [])]

    @property
    def current_option(self) -> str:
        """The chosen speaker."""
        return self.desk.speaker or NOBODY

    async def async_select_option(self, option: str) -> None:
        """Change it."""
        self.desk.speaker = None if option == NOBODY else option
        self.desk.inbox.follow_speaker()
        self.desk.changed()


class ListSelect(TalkItDoneEntity, SelectEntity, RestoreEntity):
    """The to-do list that spoken requests arrive on, for an Echo that still runs Alexa."""

    async def async_added_to_hass(self) -> None:
        """Restore it. The list itself may load later than this."""
        await super().async_added_to_hass()
        if (last := await self.async_get_last_state()) and last.state.startswith("todo."):
            self.desk.inbox.choose(last.state)

    @property
    def options(self) -> list[str]:
        """Every to-do list."""
        found = sorted(self.hass.states.async_entity_ids("todo"))
        chosen = self.desk.inbox.list_id
        return [NOBODY, *found, *([chosen] if chosen and chosen not in found else [])]

    @property
    def current_option(self) -> str:
        """The chosen list."""
        return self.desk.inbox.list_id or NOBODY

    async def async_select_option(self, option: str) -> None:
        """Change it."""
        self.desk.inbox.choose(None if option == NOBODY else option)
        self.desk.changed()
