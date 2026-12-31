"""Speech to text that can also start the talking: how a late answer reaches an Echo that cannot connect to Home Assistant.

For an announcement Home Assistant sends an ESPHome satellite the address of a sound file, and a firewall can keep the
satellite from fetching it. A reply to a request it streams down the connection it already has. So for a late answer the
satellite's own Wake button is pressed, and the request that follows is not listened to: this entity says at once what was
"heard", a word made up for this one answer, and the agent replies to that word with the answer.

Everything else is passed on to the real speech to text, up to where the speaker has finished: see listen.py.
"""

import asyncio
from collections.abc import AsyncIterable
from dataclasses import replace
from functools import partial
import time
from typing import Any, override

from pymicro_vad import MicroVad

from homeassistant.components import assist_satellite, stt
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from . import TalkItDoneEntry
from .const import DOMAIN
from .entity import TalkItDoneEntity
from .headset import after_word, ours, satellites, tell
from .listen import until_finished


async def async_setup_entry(hass: HomeAssistant, entry: TalkItDoneEntry, async_add_entities: AddConfigEntryEntitiesCallback) -> None:
    """Add it."""
    async_add_entities([Ears(entry, "ears")])


class Ears(TalkItDoneEntity, stt.SpeechToTextEntity):
    """The first real speech to text there is, with a way to skip the listening."""

    _attr_entity_category = None
    _had: tuple[str, float] = ("", 0.0)  # the satellite that brought the last words, and when they were there
    _hears = ""  # the one that is being listened to. Home Assistant may call it idle meanwhile, when a reply before it is over

    @property
    def _real(self) -> stt.SpeechToTextEntity | None:
        others = (e.entity_id for e in er.async_get(self.hass).entities.values() if e.domain == stt.DOMAIN and e.platform != DOMAIN)
        return next((real for i in sorted(others) if (real := stt.async_get_speech_to_text_entity(self.hass, i))), None)

    def _of_real(self, name: str) -> list[Any]:
        return getattr(self._real, name) if self._real else []

    supported_languages = property(lambda self: self._of_real("supported_languages"))
    supported_formats = property(lambda self: self._of_real("supported_formats"))
    supported_codecs = property(lambda self: self._of_real("supported_codecs"))
    supported_bit_rates = property(lambda self: self._of_real("supported_bit_rates"))
    supported_sample_rates = property(lambda self: self._of_real("supported_sample_rates"))
    supported_channels = property(lambda self: self._of_real("supported_channels"))

    @override
    def async_get_audio_processing(self, metadata: stt.SpeechMetadata) -> stt.SpeechAudioProcessing:
        real = self._real.async_get_audio_processing(metadata) if self._real else super().async_get_audio_processing(metadata)
        return replace(real, requires_external_vad=False)

    @override
    async def async_process_audio_stream(self, metadata: stt.SpeechMetadata, stream: AsyncIterable[bytes]) -> stt.SpeechResult:
        if self.desk.late:
            return stt.SpeechResult(self.desk.late.word, stt.SpeechResultState.SUCCESS)
        listening = self._listening()
        other = self._hears and self._hears not in [e.entity_id for e in listening]
        if other or len(listening) > 1:  # two heard the same words: the first one keeps them, this one ends without a sound
            return stt.SpeechResult("", stt.SpeechResultState.SUCCESS)
        if not self._real:
            raise HomeAssistantError("There is no speech to text for Talk It Done to use")
        finished = broken_off = False
        headset = next(filter(ours, listening), None)
        told = await tell(headset, self.desk.enabled) if headset else {}  # no other satellite is asked anything
        # The headset only comes after its second look. When the Show got its words after the user had said "Computer", they were these
        if told and self._had[0] != headset.entity_id and self._had[1] > time.monotonic() - float(told.get("woke", 0)):
            return stt.SpeechResult("", stt.SpeechResultState.SUCCESS)

        enough = asyncio.Event()  # a finger on the Show says so, see Desk.enough

        async def all_of_it() -> AsyncIterable[bytes]:
            nonlocal broken_off
            async for piece in stream:
                yield piece
            broken_off = True  # not by the user's pause: the Echo went away, just before Home Assistant cancels this

        async def sound() -> AsyncIterable[bytes]:
            nonlocal finished
            async for piece in until_finished(all_of_it(), self.desk.pause, MicroVad().Process10ms, partial(self._longer, listening), float(told.get("waits", 0)), enough):
                yield piece
            finished = not broken_off

        job = self.hass.async_create_background_task(self._real.async_process_audio_stream(metadata, sound()), "talk_it_done ears")
        self._hears = listening[0].entity_id if listening else ""
        try:
            with self.desk.hearing(self._since(listening), enough):
                result = await asyncio.shield(job)
            # Its microphone was switched off while the user spoke: Home Assistant ends the sound then, as if the user had finished
            if broken_off and any(self._muted(e) for e in listening):
                return stt.SpeechResult("", stt.SpeechResultState.SUCCESS)
            if result.text and listening:
                self._had = (listening[0].entity_id, time.monotonic())
            return self._without_word(result, told)
        except asyncio.CancelledError:  # the wake word again, or the Echo went away
            if finished:
                self.hass.async_create_background_task(self._too_late(job, told), "talk_it_done late words")
            else:
                job.cancel()
            raise
        finally:
            self._hears = ""

    @staticmethod
    def _without_word(result: stt.SpeechResult, told: dict[str, str]) -> stt.SpeechResult:
        """The headset sends its wake word along, and what was said just before it. Every other satellite's request stays whole."""
        if result.text and "word" in told:
            return replace(result, text=after_word(result.text, int(told["word"]), "waits" in told))
        return result

    async def _too_late(self, job: asyncio.Task[stt.SpeechResult], told: dict[str, str]) -> None:
        """The user had finished, and nobody waits for the user's words any more: they are shown to the user, not lost, and not sent."""
        try:
            result = self._without_word(await job, told)
        except Exception:  # noqa: BLE001  whatever it was, there are no words
            return
        if result.result is stt.SpeechResultState.SUCCESS and result.text:
            await self.desk.async_lost(result.text)

    def _listening(self) -> list[assist_satellite.AssistSatelliteEntity]:
        """The Echos, or other satellites, that listen now. The one this request comes from is among them."""
        states = self.hass.states
        return [e for e in satellites(self.hass) if (s := states.get(e.entity_id)) and s.state == "listening"]

    def _since(self, listening: list[assist_satellite.AssistSatelliteEntity]) -> int | None:
        """When the one this request comes from began to listen, as the PC was told it."""
        state = self.hass.states.get(listening[0].entity_id) if listening else None
        return int(state.last_changed_timestamp * 1000) if state else None

    @staticmethod
    def _muted(entity: assist_satellite.AssistSatelliteEntity) -> bool:
        return getattr(getattr(entity, "device", None), "is_muted", False) is True

    @staticmethod
    async def _longer(listening: list[assist_satellite.AssistSatelliteEntity]) -> bool:
        """An Echo with the Wyoming protocol gives up 30 s after the wake word. Told that the speaker stopped, it counts them again, and goes on sending what it hears."""
        for entity in listening:
            client = getattr(entity, "_client", None)
            if not hasattr(client, "write_event") or not entity.device.is_active:
                continue
            from wyoming.vad import VoiceStopped  # noqa: PLC0415  only there with the Wyoming integration

            try:
                await client.write_event(VoiceStopped().event())
            except OSError:
                return False
            return True
        return False
