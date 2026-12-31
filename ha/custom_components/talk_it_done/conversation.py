"""The conversation agent: whatever Assist heard goes to the PC, and the PC's reply is spoken."""

from typing import Literal

from homeassistant.components import conversation
from homeassistant.const import MATCH_ALL
from homeassistant.core import HomeAssistant
from homeassistant.helpers import intent
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import TalkItDoneEntry
from .entity import TalkItDoneEntity


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add the agent."""
    async_add_entities([TalkItDoneAgent(entry, "agent")])


class TalkItDoneAgent(TalkItDoneEntity, conversation.ConversationEntity):
    """Assist, answered by Claude Code."""

    _attr_name = None
    _attr_entity_category = None

    @property
    def supported_languages(self) -> list[str] | Literal["*"]:
        """The PC's fixed commands are English; prompts can be in any language."""
        return MATCH_ALL

    async def _async_handle_message(
        self, user_input: conversation.ConversationInput, chat_log: conversation.ChatLog
    ) -> conversation.ConversationResult:
        """Send it on. A satellite hears the answer later; a phone or browser waits for it here."""
        satellite = user_input.satellite_id
        if late := self.desk.take_late(user_input.text, satellite):
            return self._say(user_input, chat_log, late)
        origin = satellite or f"app:{user_input.context.user_id or 'unknown'}"
        reply = await self.desk.async_request(origin, wait=not satellite, text=user_input.text)
        # silent: it is on the Show's screen, or is read out in a moment. Not an empty reply: then the Show gets no sound at all, and is deaf until it stops waiting for one
        speech = "\u2026" if satellite and reply.get("silent") is True else reply["speech"]
        return self._say(user_input, chat_log, speech, reply.get("listen") is True)

    def _say(self, user_input: conversation.ConversationInput, chat_log: conversation.ChatLog, speech: str, listen: bool = False) -> conversation.ConversationResult:
        chat_log.async_add_assistant_content_without_tools(conversation.AssistantContent(agent_id=user_input.agent_id, content=speech))
        response = intent.IntentResponse(language=user_input.language)
        response.async_set_speech(speech)
        return conversation.ConversationResult(response=response, conversation_id=chat_log.conversation_id, continue_conversation=listen)
