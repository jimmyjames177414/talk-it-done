"""Requests from a to-do list, for an Echo that still runs Alexa: "add run the tests to my desk list".

A list does not say who added to it, or where. So an item only counts as spoken to the chosen Echo when Alexa reports, about
the same time, that this Echo heard somebody. Anything else on the list is left alone.
"""

import asyncio
import logging
import time
from typing import TYPE_CHECKING, Any

from homeassistant.components import persistent_notification
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import CALLBACK_TYPE, Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_state_change_event

if TYPE_CHECKING:
    from .desk import Desk

_LOGGER = logging.getLogger(__name__)
VOICE_S = 30  # Alexa's report that an Echo heard somebody comes up to this long before or after the item


class Inbox:
    """Watches one list."""

    def __init__(self, hass: HomeAssistant, desk: Desk) -> None:
        """Watch nothing yet."""
        self.hass = hass
        self._desk = desk
        self.list_id: str | None = None
        self._seen: set[str] | None = None  # None: not read since it was chosen, so everything on it is old
        self._away = True
        self._reading = asyncio.Lock()
        self._heard = asyncio.Condition()
        self._heard_at = float("-inf")
        self._voice_id: str | None = None
        self._stop_list: CALLBACK_TYPE | None = None
        self._stop_voice: CALLBACK_TYPE | None = None

    @callback
    def choose(self, list_id: str | None) -> None:
        """Watch this list from now on. What is on it already is never sent."""
        self.stop()
        self.list_id, self._seen, self._away = list_id, None, True
        if list_id:
            self._stop_list = async_track_state_change_event(self.hass, [list_id], self._changed)
            self.follow_speaker()
            self.hass.async_create_task(self._read())

    @callback
    def stop(self) -> None:
        """Let go of the list and the Echo."""
        for stop in (self._stop_list, self._stop_voice):
            if stop:
                stop()
        self._stop_list = self._stop_voice = self._voice_id = None

    @callback
    def follow_speaker(self) -> None:
        """The chosen speaker is also the Echo that may be spoken to: find the entity that says it heard somebody."""
        registry = er.async_get(self.hass)
        speaker = registry.async_get(self._desk.speaker or "")
        voice = next(
            (
                e.entity_id
                for e in (er.async_entries_for_device(registry, speaker.device_id) if speaker and speaker.device_id else [])
                if e.domain == "event" and e.translation_key == "voice_event"
            ),
            None,
        )
        if voice == self._voice_id:
            return
        if self._stop_voice:
            self._stop_voice()
        self._voice_id, self._heard_at = voice, float("-inf")
        self._stop_voice = async_track_state_change_event(self.hass, [voice], self._on_voice) if voice else None

    async def _on_voice(self, event: Event[EventStateChangedData]) -> None:
        new, old = event.data["new_state"], event.data["old_state"]
        # Back from "unavailable" is not somebody speaking, and what we make the Echo say is reported without a command
        if new is None or old is None or old.state == STATE_UNAVAILABLE or new.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            return
        if new.attributes.get("voice_command"):
            async with self._heard:
                self._heard_at = time.monotonic()
                self._heard.notify_all()

    async def _spoken_here(self, item_at: float) -> bool:
        """Did the chosen Echo hear somebody about when the item came?"""
        self.follow_speaker()
        if not self._voice_id:
            return False
        try:
            async with asyncio.timeout(max(0, item_at + VOICE_S - time.monotonic())), self._heard:
                await self._heard.wait_for(lambda: self._heard_at >= item_at - VOICE_S)
        except TimeoutError:
            return False
        return True

    async def _changed(self, event: Event[EventStateChangedData]) -> None:
        await self._read()

    async def _read(self) -> None:
        """Find what is new on the list."""
        async with self._reading:
            list_id = self.list_id
            state = self.hass.states.get(list_id) if list_id else None
            if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
                self._away = True
                return
            try:
                got = await self.hass.services.async_call("todo", "get_items", {"entity_id": list_id}, blocking=True, return_response=True)
            except HomeAssistantError as err:
                _LOGGER.warning("Could not read %s (%s)", list_id, type(err).__name__)
                return
            if list_id != self.list_id:
                return
            items: list[dict[str, Any]] = got[list_id]["items"]
            first, was_away = self._seen is None, self._away
            seen = self._seen or set()
            new = [i for i in items if i["uid"] not in seen and i["status"] != "completed"]
            self._seen, self._away = {i["uid"] for i in items}, False
        if first:
            return
        if was_away:  # it may be hours old
            for item in new:
                self._leave(item["summary"], "it was added while the list was not connected")
            return
        now = time.monotonic()
        for item in new:
            self.hass.async_create_task(self._handle(list_id, item, now))

    async def _handle(self, list_id: str, item: dict[str, Any], at: float) -> None:
        text = item["summary"]
        if not await self._spoken_here(at):
            self._leave(text, "it was not spoken to the chosen Echo")
            return
        try:
            await self.hass.services.async_call("todo", "update_item", {"entity_id": list_id, "item": item["uid"], "status": "completed"}, blocking=True)
        except HomeAssistantError as err:
            _LOGGER.warning("Could not tick off a request (%s)", type(err).__name__)
        speaker = self._desk.speaker or ""
        reply = await self._desk.async_request(speaker, text=text)
        if reply.get("silent") is not True:
            await self._desk.async_speak(reply["speech"], speaker)

    @callback
    def _leave(self, text: str, why: str) -> None:
        persistent_notification.async_create(self.hass, f'"{text[:200]}" was not sent to Claude, because {why}.', "Talk It Done", f"talk_it_done_list_{time.monotonic_ns()}")
