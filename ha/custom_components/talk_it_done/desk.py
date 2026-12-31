"""The Home Assistant end of Talk It Done: signed messages to and from the PC, and where answers are spoken."""

import asyncio
from collections import deque
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import timedelta
import logging
import re
import time
from typing import Any
from uuid import uuid4

from homeassistant.components import assist_pipeline, assist_satellite, mqtt, persistent_notification, tts
from homeassistant.const import STATE_UNAVAILABLE
from homeassistant.core import CALLBACK_TYPE, Event, EventStateChangedData, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import TrackStates, async_call_later, async_track_state_change_filtered, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import ANSWER_S, BACK_S, BEGIN_S, CUT_S, DOMAIN, HEADER, HEARTBEAT_S, OFFLINE_S, QUIET_S, READ_S, REPLY_S, SPEAK_S, SPOKEN_S, TOPIC, TURN_S, WAITS_S
from .envelope import seal, unseal
from .headset import ours, satellites, tell
from .inbox import Inbox

_LOGGER = logging.getLogger(__name__)
SATELLITE = "assist_satellite."
MARK = re.compile("[\U000e0000-\U000e007f]+")  # the PC's sign for which voice reads a text. Only our own speech program takes it off, see service/speech/voices.mjs


def plain(text: str) -> str:
    """For whoever reads it, and for other speakers."""
    return MARK.sub("", text)


@dataclass
class Late:
    """An answer that waits for a satellite to start a request, see stt.py."""

    word: str
    satellite: str
    message: str
    taken: asyncio.Future[None]


@dataclass
class Sound:
    """One piece, spoken."""

    url: str
    seconds: asyncio.Task[float | None]
    begun: asyncio.Future[None]  # its first words are there, or there will be none


@dataclass
class Reading:
    """What is being spoken, in pieces. id: the PC's name for it; it wants to know which piece has begun."""

    pieces: list[str]
    id: str | None = None
    at: int = 0  # the piece that is next, or being spoken
    begun: bool = False
    stopped: bool = False
    until: float = 0.0  # when it is given up, once it waits for the headset


class Desk:
    """One connection to the PC."""

    def __init__(self, hass: HomeAssistant, secret: str) -> None:
        """Start with voice off. Within its hours the clock switches it on again, unless the user had switched it off."""
        self.hass = hass
        self._secret = secret
        self.enabled = False
        self.settings: dict[str, Any] = {
            "mode": "conversation",
            "notify": "all",
            "quiet": False,
            "quietFrom": "22:00",
            "quietTo": "07:00",
            "everySession": False,
            "clock": True,
            "voiceFrom": "07:00",
            "voiceTo": "23:00",
        }
        self._hearing = 0  # requests that are being listened to, or written down
        self._idle: str | None = None  # said it was idle meanwhile
        self._listens: tuple[int, asyncio.Event] | None = None  # since when somebody is listened to, and what ends it
        self.pause = 3.0  # seconds of silence that end a spoken request
        self.minutes = 240  # outside its hours voice switches itself off after this long; 0 = never
        self.speaker: str | None = None  # speaks what no satellite asked for
        self.state: dict[str, Any] = {}
        self._heard = 0.0
        self._online = False
        self._last_ts = 0
        self._recent: deque[Any] = deque(maxlen=50)
        self._last_control = 0
        self._replies: dict[str, asyncio.Future[dict[str, Any]]] = {}
        self._answers: dict[str, asyncio.Future[str]] = {}
        self._listeners: list[Callable[[], None]] = []
        self._stops: list[CALLBACK_TYPE] = []
        self._auto_off: CALLBACK_TYPE | None = None
        self._until: str | None = None
        self._since: float | None = None  # when the hours it is in started, at the last look; None = outside them
        self._off: Store[dict[str, float]] = Store(hass, 1, f"{DOMAIN}.voice", private=True)
        self._speaking = asyncio.Lock()
        self._waiting: deque[tuple[Reading, str]] = deque()  # answers for the headset, and which one
        self._waiter: asyncio.Task[None] | None = None
        self.late: Late | None = None
        self.reading: Reading | None = None
        self.inbox = Inbox(hass, self)

    async def async_start(self) -> None:
        """Subscribe, and start repeating the switches to the PC."""
        for topic, handler in (
            ("reply", self._on_reply),
            ("announce", self._on_announce),
            ("state", self._on_state),
        ):
            self._stops.append(await mqtt.async_subscribe(self.hass, TOPIC.format(topic), self._signed(handler), 1))
        self._stops.append(await mqtt.async_subscribe(self.hass, TOPIC.format("online"), self._on_online, 1))
        self._stops.append(async_track_time_interval(self.hass, self._beat, timedelta(seconds=HEARTBEAT_S)))
        self._stops.append(async_track_state_change_filtered(self.hass, TrackStates(False, set(), {"assist_satellite"}), self._ear).async_remove)

    async def async_stop(self) -> None:
        """Tell the PC voice is off, then let go."""
        self.enabled = False
        self._waiting.clear()
        self.hush()
        await self.async_control()
        for stop in self._stops:
            stop()
        self._stops.clear()
        self.inbox.stop()
        if self._auto_off:
            self._auto_off()

    @callback
    def listen(self, update: Callable[[], None]) -> CALLBACK_TYPE:
        """Call update whenever anything shown on the dashboard changes."""
        self._listeners.append(update)
        return lambda: self._listeners.remove(update)

    @callback
    def changed(self) -> None:
        """Refresh the entities."""
        for update in list(self._listeners):
            update()

    @property
    def online(self) -> bool:
        """Is the PC's service there?"""
        return self._online and time.monotonic() - self._heard < OFFLINE_S

    # Out

    async def _publish(self, kind: str, body: dict[str, Any]) -> None:
        topic = TOPIC.format(kind)
        await mqtt.async_publish(self.hass, topic, seal(self._secret, topic, body), qos=1, retain=False)

    async def _ear(self, event: Event[EventStateChangedData]) -> None:
        """An Echo starts to listen, think or speak: the picture on the Show follows it."""
        new, old = event.data["new_state"], event.data["old_state"]
        if new is None or (old and old.state == new.state):
            return
        if new.state == "idle" and self.reading and self.reading.begun:
            return  # between two pieces, or async_speak tells it
        await self._tell_ear(new.entity_id, new.state, int(new.last_changed_timestamp * 1000))

    @contextmanager
    def hearing(self, since: int | None = None, enough: asyncio.Event | None = None) -> Iterator[None]:
        """While somebody speaks to an Echo. Home Assistant says "idle" in the middle of that, when it counts a reply before it as over.
        since: when that Echo began to listen, enough: ends it."""
        self._hearing += 1
        mine = (since, enough) if since and enough else None
        self._listens = mine or self._listens
        try:
            yield
        finally:
            self._hearing -= 1
            if mine and self._listens is mine:
                self._listens = None
            self.hass.async_create_background_task(self._after_hearing(), "talk_it_done after listening")

    async def _after_hearing(self) -> None:
        """The idle that was not passed on, if it is one after all."""
        await asyncio.sleep(0.5)
        satellite, self._idle = self._idle, None
        if satellite and not self._hearing and (state := self.hass.states.get(satellite)) and state.state == "idle":
            await self._tell_ear(satellite, "idle")

    async def _tell_ear(self, key: str, state: str, ts: int | None = None, **piece: Any) -> None:
        if state == "idle" and self._hearing:
            self._idle = key
            return
        try:
            await self._publish("ear", {"ts": ts or int(time.time() * 1000), "key": key, "state": state, **piece})
        except HomeAssistantError as err:
            _LOGGER.debug("State of %s not sent: %s", key, err)

    async def async_control(self) -> None:
        """Send the switches. The PC refuses one that is not newer than the last."""
        ts = self._last_control = max(int(time.time() * 1000), self._last_control + 1)
        quiet = self.settings["quiet"]
        body = {
            "ts": ts,
            "enabled": self.enabled,
            "mode": self.settings["mode"],
            "notify": self.settings["notify"],
            "quietFrom": self.settings["quietFrom"] if quiet else None,
            "quietTo": self.settings["quietTo"] if quiet else None,
            "everySession": self.settings["everySession"],
        }
        registry = er.async_get(self.hass)
        for entity in filter(ours, satellites(self.hass)):
            self.hass.async_create_task(tell(entity, self.enabled))
            if (entry := registry.async_get(entity.entity_id)) and DOMAIN not in entry.options:
                registry.async_update_entity_options(entity.entity_id, DOMAIN, {"headset": True})
        try:
            await self._publish("control", body)
        except HomeAssistantError as err:
            _LOGGER.debug("Switches not sent: %s", err)

    async def _beat(self, _now: Any) -> None:
        await self._clock()
        await self.async_control()
        self.changed()

    async def async_set(self, **settings: Any) -> None:
        """Change a setting and tell the PC at once."""
        self.settings.update(settings)
        await self.async_control()
        self.changed()

    async def async_voice(self, on: bool) -> None:
        """The main switch. It goes off again at the end of its hours, or outside them after self.minutes."""
        self.enabled = on
        if not on:
            self.hush()
        if self._auto_off:
            self._auto_off()
            self._auto_off = None
        self._until = None
        if on and self.minutes and not self.within():
            self._auto_off = async_call_later(self.hass, self.minutes * 60, self._time_up)
            self._until = (dt_util.now() + timedelta(minutes=self.minutes)).strftime("%H:%M")
        await self.async_control()
        self.changed()

    async def async_by_hand(self, on: bool) -> None:
        """The user used the switch. Off stays off until its hours next start, over a restart too."""
        await self.async_voice(on)
        await self._off.async_save({} if on else {"off": time.time()})

    def within(self) -> bool:
        """Is it now within the hours that voice is on by itself?"""
        now = dt_util.now().strftime("%H:%M")
        start, end = self.settings["voiceFrom"], self.settings["voiceTo"]
        return self.settings["clock"] and (start <= now < end if start <= end else now >= start or now < end)

    @property
    def until(self) -> str | None:
        """When voice switches itself off."""
        return (self.settings["voiceTo"] if self.within() else self._until) if self.enabled else None

    async def _clock(self) -> None:
        """Switch voice when its hours start and end. In between the switch is the user's."""
        hour, minute = map(int, self.settings["voiceFrom"].split(":"))
        start = (now := dt_util.now()).replace(hour=hour, minute=minute, second=0, microsecond=0)
        start -= timedelta(days=start > now)
        was, self._since = self._since, start.timestamp() if self.within() else None
        if self._since == was:
            return
        if self._since is None:  # they ended. Or the user switched the clock itself off: then voice gets its timer back
            await self.async_voice(self.enabled and not self.settings["clock"])
        elif (await self._off.async_load() or {}).get("off", 0) < self._since:  # not if the user switched voice off within them
            await self.async_voice(True)

    async def _time_up(self, _now: Any) -> None:
        self._auto_off = None
        await self.async_voice(False)

    async def async_request(self, origin: str, wait: bool = False, **what: Any) -> dict[str, Any]:
        """Send one request and return the PC's reply, or a reply that says why there is none.

        wait: also wait for Claude's answer, for a phone or browser that nothing can be announced on.
        """
        if not self.enabled:
            return {"speech": "Talk It Done is switched off."}
        if not self.online:
            return {"speech": "The PC is not connected, so nothing was sent."}
        request = uuid4().hex
        reply = self._replies[request] = self.hass.loop.create_future()
        answer = self.hass.loop.create_future()
        if wait:
            self._answers[request] = answer
        try:
            await self._publish("request", {"ts": int(time.time() * 1000), "id": request, "origin": {"key": origin}, **what})
            async with asyncio.timeout(REPLY_S):
                got = await reply
            if wait:
                got = {**got, "speech": plain(got["speech"])}
            if wait and got.get("pending"):
                try:
                    async with asyncio.timeout(ANSWER_S):
                        return {**got, "speech": await answer}
                except TimeoutError:
                    return {**got, "speech": f"{got['speech']} It is still working. Ask me to read the last response in a while."}
            return got
        except TimeoutError:
            return {"speech": "The PC did not answer. Check it before you ask again."}
        except HomeAssistantError:
            return {"speech": "The message broker is not connected, so nothing was sent."}
        finally:
            self._replies.pop(request, None)
            self._answers.pop(request, None)

    async def async_lost(self, text: str) -> None:
        """Words that were written down after the Echo had stopped waiting for them. The PC shows them and says so."""
        if self.enabled and self.online:
            _LOGGER.warning("A request was heard too late and not sent")
            try:
                await self._publish("request", {"ts": int(time.time() * 1000), "id": uuid4().hex, "origin": {"key": self.speaker or ""}, "text": text[:900], "lost": True})
            except HomeAssistantError:
                pass

    # In

    def _signed(self, handler: Callable[[dict[str, Any]], None]) -> Callable[[mqtt.ReceiveMessage], None]:
        @callback
        def receive(msg: mqtt.ReceiveMessage) -> None:
            body = None if msg.retain else unseal(self._secret, msg.topic, str(msg.payload))
            if body is None or not isinstance(body.get("ts"), int):
                _LOGGER.warning("Refused a message on %s that the PC did not sign", msg.topic)
                return
            # Replies, announcements and states all come from one clock, so an older one, or the same one again, is a
            # replay (or the broker delivering twice)
            if body["ts"] < self._last_ts - 5000 or msg.payload in self._recent:
                _LOGGER.debug("Refused a repeated message on %s", msg.topic)
                return
            self._recent.append(msg.payload)
            self._last_ts = max(self._last_ts, body["ts"])
            self._heard = time.monotonic()
            handler(body)

        return receive

    @callback
    def _on_online(self, msg: mqtt.ReceiveMessage) -> None:
        was, self._online = self._online, msg.payload == "online"
        if self._online and not was:
            self._heard = time.monotonic()
            self.hass.async_create_task(self.async_control())  # it counts as off until it hears this
        self.changed()

    @callback
    def _on_state(self, body: dict[str, Any]) -> None:
        self.state = body
        self.changed()

    @callback
    def _on_reply(self, body: dict[str, Any]) -> None:
        future = self._replies.get(str(body.get("id")))
        if future and not future.done() and isinstance(body.get("speech"), str):
            future.set_result(body)

    @callback
    def _on_announce(self, body: dict[str, Any]) -> None:
        if body.get("kind") == "hush":
            return self.hush()
        if body.get("kind") == "enough":
            return self.enough(body.get("since"))
        speech, pieces = body.get("speech"), body.get("pieces")
        if not isinstance(speech, str) or not speech:
            return
        future = self._answers.get(str(body.get("request")))
        if future and not future.done():
            future.set_result(plain(speech))
        elif body.get("speak") is True and self.enabled:
            origin = body.get("origin") or {}
            whole = Reading(pieces if isinstance(pieces, list) and all(isinstance(p, str) for p in pieces) and pieces else [speech], str(body.get("reading") or "") or None)
            self.hass.async_create_task(self.async_speak(whole, str(origin.get("key", ""))))

    @callback
    def enough(self, since: Any) -> None:
        """The user tapped the Show and nothing on the PC could be paused: end the listening with the words so far. since: when what was tapped on
        began to listen. One that began later is another request, and goes on."""
        if self._listens and isinstance(since, int) and since >= self._listens[0]:
            self._listens[1].set()

    @callback
    def hush(self) -> None:
        """Speak no further piece. The one that a satellite already has ends by itself."""
        if self.reading:
            self.reading.stopped = True

    async def async_speak(self, what: str | Reading, origin: str = "") -> None:
        """Say it on the Echo that asked, else on the chosen speaker, else leave it as a notification. An answer for the headset waits for it."""
        reading = what if isinstance(what, Reading) else Reading([what])
        private = self._private(origin)
        targets = dict.fromkeys(t for t in (origin if origin.startswith(SATELLITE) else None, None if private else self.speaker) if t)
        async with self._speaking:  # one at a time: an announcement cuts off the one before it
            if reading.id and not self.enabled:  # switched off while it waited
                return
            self.reading = reading
            try:
                for target in targets:
                    spoken = await self._speak_on(target, reading)
                    if spoken or reading.stopped:
                        return
                    if spoken is None:
                        break
            finally:
                self.reading = None
                if reading.begun and (state := self.hass.states.get(target)):
                    await self._tell_ear(target, state.state if target.startswith(SATELLITE) else "idle")
        if private:
            return await self._wait(reading, origin)
        persistent_notification.async_create(self.hass, plain(" ".join(reading.pieces[reading.at :])), "Talk It Done", f"talk_it_done_{uuid4().hex}")

    async def _wait(self, reading: Reading, origin: str) -> None:
        """Nobody can hear it in the headset now, and it is for nobody else. The Show only says that there is one."""
        if reading.until:  # it was its turn, and the headset went again
            return self._waiting.appendleft((reading, origin))
        reading.until = time.monotonic() + WAITS_S
        self._waiting.append((reading, origin))
        if not self._waiter or self._waiter.done():
            self._waiter = self.hass.async_create_background_task(self._until_back(), "talk_it_done waiting answers")
        await self._tell_ear(origin, "waits", reading=reading.id)

    async def _until_back(self) -> None:
        while self._waiting:
            await asyncio.sleep(BACK_S)
            while self._waiting and (not self.enabled or time.monotonic() > self._waiting[0][0].until):
                self._waiting.popleft()  # "read your last response" still has it
            if self._waiting and "there" in await tell(self._entity(self._waiting[0][1]), self.enabled) and self._waiting:
                await self.async_speak(*self._waiting.popleft())

    @callback
    def _entity(self, satellite: str) -> assist_satellite.AssistSatelliteEntity | None:
        return next((e for e in satellites(self.hass) if e.entity_id == satellite), None)

    @callback
    def _private(self, satellite: str) -> bool:
        """Is it the headset, whose answers are for nobody else? Stored too: after a restart of Home Assistant it is not there before its service is."""
        entry = er.async_get(self.hass).async_get(satellite)
        return ours(self._entity(satellite)) or bool(entry and entry.options.get(DOMAIN, {}).get("headset"))

    @callback
    def _line(self, satellite: str) -> Any:
        """The connection to a satellite with the Wyoming protocol, while it is there."""
        client = getattr(self._entity(satellite), "_client", None)
        reader = getattr(client, "_reader", None)
        return client if reader and not reader.at_eof() else None

    async def _speak_on(self, target: str, reading: Reading) -> bool | None:
        """True: spoken, or cut off by the user. False: certainly not. None: it never came back, so it may have been, and is not repeated."""
        satellite = target.startswith(SATELLITE)
        last, failed, ahead = len(reading.pieces) - 1, 0, None
        try:
            while failed < 3:
                state = self.hass.states.get(target)
                if state is None or state.state == STATE_UNAVAILABLE:
                    return False
                # Killed in the middle of a reply it stays "responding" in Home Assistant: nothing to wait for, and the Show has to go on
                if self._private(target) and "there" not in await tell(self._entity(target), self.enabled):
                    return False
                if satellite and reading.at == 0:
                    await self._until_quiet(target)
                    if (wake := self._wake_button(target)) and await self._speak_in_turn(target, wake, reading):
                        return True
                if reading.stopped:
                    return True
                # In pieces, or the wake word would have to wait until the sound of all of it is made: an Echo listens only then
                until = reading.at if satellite else last
                message = " ".join(reading.pieces[reading.at : until + 1])
                sound, ahead = (ahead or self._sound(target, message)) if satellite else None, None
                if sound and reading.at == 0:  # the voice takes a second or more to begin, and the user may have said the wake word by then
                    await asyncio.wait((sound.begun,), timeout=BEGIN_S)
                    await self._until_quiet(target)
                    if reading.stopped:
                        return True
                if self._private(target) and "there" not in await tell(self._entity(target), self.enabled):
                    return False  # before its words are on the Show
                await self._begun(target, reading, until, sound)
                began, line = time.monotonic(), self._line(target)
                speaking = self.hass.async_create_task(self._say(target, message, sound))
                try:
                    if sound and until < last:  # the next piece is made while this one is spoken
                        await asyncio.wait((speaking, sound.seconds), return_when=asyncio.FIRST_COMPLETED)
                        ahead = self._sound(target, reading.pieces[until + 1])
                    await speaking
                except TimeoutError:
                    _LOGGER.warning("%s did not say that it finished speaking", target)
                    return None
                except HomeAssistantError as err:
                    failed += 1
                    _LOGGER.warning("%s did not speak (%s), try %s", target, type(err).__name__, failed)
                    await asyncio.sleep(3)
                    continue
                except OSError as err:  # it is gone, and is not back in three seconds
                    _LOGGER.warning("%s is not connected (%s)", target, type(err).__name__)
                    return False
                finally:
                    speaking.cancel()
                if line and self._line(target) is not line:  # Home Assistant only sees that no more is played
                    _LOGGER.warning("%s went away while it spoke", target)
                    return False
                took = time.monotonic() - began
                # A satellite returns when it has finished. One that is on Do not disturb, or could not fetch the sound,
                # also returns, at once, and Home Assistant does not tell the two apart.
                made = sound.seconds.result() if sound and sound.seconds.done() else None
                if satellite and took < SPOKEN_S:
                    return bool(reading.at and made)  # after a first piece it was the user's wake word
                reading.at, failed = until + 1, 0
                if until == last:
                    return True
                if made and took < made - CUT_S:
                    return True
                await asyncio.sleep(0.05)
                if self._hearing or (state := self.hass.states.get(target)) and state.state in ("listening", "processing"):
                    return True  # cut off in its last moment
            return False
        finally:
            if ahead:
                ahead.seconds.cancel()

    async def _say(self, target: str, message: str, sound: Sound | None) -> None:
        domain, action = ("assist_satellite", "announce") if target.startswith(SATELLITE) else ("notify", "send_message")
        if not target.startswith(SATELLITE):
            message = plain(message)
        media = {"media_id": sound.url, "preannounce": False} if sound else {}
        async with asyncio.timeout(SPEAK_S):
            await self.hass.services.async_call(domain, action, {"entity_id": target, "message": message, **media}, blocking=True)

    async def _begun(self, target: str, reading: Reading, piece: int, sound: Sound | None) -> None:
        """Tell the PC, for the words on the Show."""
        reading.begun = True
        if reading.id:
            seconds = sound.seconds.result() if sound and sound.seconds.done() else None
            await self._tell_ear(target, "responding", reading=reading.id, piece=piece, seconds=seconds)

    @callback
    def _sound(self, satellite: str, message: str) -> Sound | None:
        """Have a piece spoken into a sound that the satellite's announcement can fetch, from its first word on."""
        entity, pipeline = self._entity(satellite), self._pipeline(satellite)
        if not entity or not pipeline or not pipeline.tts_engine:
            return None
        options = {**({tts.ATTR_VOICE: pipeline.tts_voice} if pipeline.tts_voice else {}), **(entity.tts_options or {})}
        try:
            stream = tts.async_create_stream(self.hass, pipeline.tts_engine, language=pipeline.tts_language, options=options)
            stream.async_set_message(message)
        except HomeAssistantError as err:
            _LOGGER.warning("No sound for a piece of an answer (%s)", type(err).__name__)
            return None

        begun = self.hass.loop.create_future()

        async def seconds() -> float | None:
            """How long it takes to say, once it is all there."""
            size = 0
            try:
                async for part in stream.async_stream_result():
                    size += len(part)
                    if size > HEADER and not begun.done():
                        begun.set_result(None)
            except Exception:  # noqa: BLE001  whoever plays it finds out too
                return None
            finally:
                if not begun.done():
                    begun.set_result(None)
            rate = options.get(tts.ATTR_PREFERRED_SAMPLE_RATE)
            return round(size / 2 / rate, 1) if options.get(tts.ATTR_PREFERRED_FORMAT) == "wav" and rate else None

        return Sound(stream.url, self.hass.async_create_task(seconds()), begun)

    async def _until_quiet(self, satellite: str, seconds: float = QUIET_S) -> None:
        """An announcement cancels what a satellite is doing, so wait while someone is talking to it."""
        for _ in range(int(seconds / 0.2)):
            state = self.hass.states.get(satellite)
            if not self._hearing and (state is None or state.state not in ("listening", "processing", "responding")):
                return
            await asyncio.sleep(0.2)

    @callback
    def _pipeline(self, satellite: str) -> assist_pipeline.Pipeline | None:
        """The assistant that this satellite uses."""
        if not (entity := self._entity(satellite)):
            return None
        chosen = self.hass.states.get(entity.pipeline_entity_id or "")
        pipelines = assist_pipeline.async_get_pipelines(self.hass)
        return next((p for p in pipelines if chosen and p.name == chosen.state), None) or assist_pipeline.async_get_pipeline(self.hass)

    @callback
    def _wake_button(self, satellite: str) -> str | None:
        """The button that makes this satellite start a request (TECHO5 has one), if that request comes past stt.py."""
        registry = er.async_get(self.hass)
        ears = registry.async_get_entity_id("stt", DOMAIN, f"{DOMAIN}_ears")
        entry = registry.async_get(satellite)
        pipeline = self._pipeline(satellite)
        if not pipeline or not entry or not entry.config_entry_id or not ears or pipeline.stt_engine != ears:
            return None
        ours = er.async_entries_for_config_entry(registry, entry.config_entry_id)
        wakes = sorted((e.unique_id, e.entity_id) for e in ours if e.domain == "button" and e.original_name == "Wake")
        return wakes[0][1] if wakes else None  # there is one for each of its assistants, the first one first

    async def _speak_in_turn(self, satellite: str, wake: str, reading: Reading) -> bool:
        """Have the satellite start a request, and give it this as the reply."""
        self.late = Late(f"late {uuid4().hex}", satellite, " ".join(reading.pieces), self.hass.loop.create_future())
        try:
            await self.hass.services.async_call("button", "press", {"entity_id": wake}, blocking=True)
            async with asyncio.timeout(TURN_S):
                await self.late.taken
        except TimeoutError, HomeAssistantError:
            _LOGGER.warning("%s did not start a request for a late answer", satellite)
            return False
        finally:
            self.late = None
        await self._begun(satellite, reading, len(reading.pieces) - 1, None)
        reading.at = len(reading.pieces)
        await self._until_quiet(satellite, READ_S)
        return True

    @callback
    def take_late(self, text: str, satellite: str | None) -> str | None:
        """The answer this request was started for, if it was."""
        late = self.late
        if not late or text != late.word or late.taken.done():
            return None
        if satellite != late.satellite:
            return "Sorry, say that again."  # somebody spoke to another satellite in that same second
        late.taken.set_result(None)
        return late.message
