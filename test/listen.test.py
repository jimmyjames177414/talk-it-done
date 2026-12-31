"""How long a spoken request may be, and that no words are lost. Run by test/listen.test.mjs."""
import asyncio
from array import array
import pathlib
import sys
import time
from contextlib import contextmanager
from types import SimpleNamespace as Some
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "ha"))
from custom_components.talk_it_done import desk as desk_module, headset, listen, stt as module  # noqa: E402
from custom_components.talk_it_done.desk import Desk, Reading  # noqa: E402
from homeassistant.components import assist_satellite, stt  # noqa: E402

SAID = stt.SpeechResult("Delete the old branches.", stt.SpeechResultState.SUCCESS)


def tone(loud: int) -> bytes:
    return array("h", [loud, -loud] * 80).tobytes()


async def spoken(words: float, silence: float = 60):
    """Words for so many seconds, then an empty room."""
    for n in range(int((words + silence) * 100)):
        yield tone(6000 if n < words * 100 else 40)


async def length(words: float, pause: float = 3.0, longer=None, silence: float = 60, skip: float = 0) -> float:
    voice = lambda piece: 0.99 if piece == tone(6000) else 0.0  # noqa: E731
    return round(len([1 async for _ in listen.until_finished(spoken(words, silence), pause, voice, longer, skip)]) / 100, 1)


class Real:
    """Speech to text that writes the words down when it is told to."""

    def __init__(self) -> None:
        self.go, self.heard, self.stopped = asyncio.Event(), 0, False

    async def async_process_audio_stream(self, _metadata, stream):
        try:
            async for _ in stream:
                self.heard += 1
            await self.go.wait()
        except asyncio.CancelledError:
            self.stopped = True
            raise
        return SAID


tapped = []  # since when, and what ends it, of each request


@contextmanager
def hearing(since=None, enough=None):
    tapped.append((since, enough))
    yield


async def ears(run) -> tuple[Real, AsyncMock]:
    real, jobs = Real(), []
    hass = MagicMock()
    hass.async_create_background_task = lambda job, _name: jobs.append(asyncio.create_task(job)) or jobs[-1]
    desk = Some(pause=3.0, late=None, async_lost=AsyncMock(), hearing=hearing, enabled=True)
    with patch.object(module.Ears, "_real", real), patch.object(module.Ears, "desk", desk, create=True), patch.object(module.Ears, "hass", hass, create=True):
        e = module.Ears.__new__(module.Ears)
        await run(e, real)
        await asyncio.gather(*jobs, return_exceptions=True)
    return real, desk.async_lost


class Registry:
    """What Home Assistant keeps about its entities, over a restart too."""

    def __init__(self) -> None:
        self.entities = {}
        self.async_get = self.entities.get

    def async_update_entity_options(self, entity_id, domain, options) -> None:
        self.entities[entity_id].options = {domain: options}


registry = Registry()
desk_module.er = Some(async_get=lambda _hass: registry)


async def main() -> None:
    assert 4.9 < await length(2) < 5.2, "three seconds of silence end a short one"
    assert 9.9 < await length(5) < 10.2, "in a long one the user may think for two more"

    async def thinks():  # 4 s of words, 4 s of thinking, 2 s of words
        for loud, seconds in ((6000, 4), (40, 4), (6000, 2), (40, 60)):
            for _ in range(seconds * 100):
                yield tone(loud)

    heard_all = len([1 async for _ in listen.until_finished(thinks(), 3, lambda piece: 0.99 if piece == tone(6000) else 0.0)]) / 100
    assert 14.9 < heard_all < 15.2, "what the user says after thinking belongs to it"
    assert 24.9 < await length(100) < 25.1, "without more time from the Echo it ends in time for the words"
    more, none = AsyncMock(return_value=True), AsyncMock(return_value=False)
    assert 44.9 < await length(100, longer=more) < 45.1 and more.await_count == 1, "with it the user has 45 seconds"
    assert 34.9 < await length(30, longer=AsyncMock(return_value=True)) < 35.2
    assert 24.9 < await length(100, longer=none) < 25.1
    assert await length(5, longer=more) < 11 and more.await_count == 1, "a short request needs none"

    assert 3.9 < await length(1) < 4.1 and 8.9 < await length(1, skip=1) < 9.1, "the wake word alone is not the user's request: the user has time to begin"

    async def video(loud):  # 5 s of the user's words, then another voice goes on
        for n in range(6000):
            yield tone(6000 if n < 500 else loud)

    until = lambda loud: listen.until_finished(video(loud), 3, lambda _: 0.99)  # noqa: E731
    assert 9.9 < len([1 async for _ in until(250)]) / 100 < 10.2, "28 dB fainter: a video in the room does not keep it listening"
    assert len([1 async for _ in until(600)]) / 100 > 24.9, "20 dB fainter may still be the user"

    async def stops():
        yield tone(6000)
        await asyncio.sleep(60)

    with patch.object(listen, "STALL_S", 0.05):
        assert len([1 async for _ in listen.until_finished(stops(), 3, lambda _: 0.99)]) == 1, "no more sound comes: that ends it too"

    async def heard(e, real):
        real.go.set()
        assert (await e.async_process_audio_stream(None, spoken(1))) is SAID

    real, lost = await ears(heard)
    assert real.heard > 300 and not lost.await_count

    async def given_up(e, real):
        run = asyncio.create_task(e.async_process_audio_stream(None, spoken(1)))
        while real.heard < 300 or not run:
            await asyncio.sleep(0.001)
        await asyncio.sleep(0.3)
        run.cancel()
        assert isinstance((await asyncio.gather(run, return_exceptions=True))[0], asyncio.CancelledError)
        real.go.set()

    real, lost = await ears(given_up)
    assert not real.stopped and lost.await_args.args == (SAID.text,), "nobody waits for the words any more: they are not lost"

    async def broken_off(e, real):
        run = asyncio.create_task(e.async_process_audio_stream(None, stops()))
        while not real.heard:
            await asyncio.sleep(0.001)
        run.cancel()
        await asyncio.gather(run, return_exceptions=True)

    real, lost = await ears(broken_off)
    assert real.stopped and not lost.await_count, "broken off while the user spoke: half a request is nothing"

    async def went_away(e, real):
        run = asyncio.create_task(e.async_process_audio_stream(None, spoken(1, silence=0)))
        while real.heard < 100:
            await asyncio.sleep(0.001)
        await asyncio.sleep(0.05)
        run.cancel()
        await asyncio.gather(run, return_exceptions=True)
        real.go.set()

    real, lost = await ears(went_away)
    assert not lost.await_count, "the Echo went away while the user spoke: the half that was heard is not offered to be sent"

    client, other = Some(write_event=AsyncMock()), Some(write_event=AsyncMock())
    e = module.Ears.__new__(module.Ears)
    echo = lambda name, client: Some(entity_id=name, device=Some(is_active=True, is_muted=False), _client=client)  # noqa: E731
    e.hass = Some(
        data={assist_satellite.DATA_COMPONENT: Some(entities=[echo("answers", other), Some(entity_id="phone"), echo("listens", client)])},
        states={"answers": Some(state="responding"), "phone": Some(state="listening", last_changed_timestamp=1.0), "listens": Some(state="listening", last_changed_timestamp=1.0)},
    )
    assert await e._longer(e._listening()) and client.write_event.await_args.args[0].type == "voice-stopped" and not other.write_event.await_count
    client.write_event.side_effect = ConnectionResetError
    assert not await e._longer(e._listening())

    # Two that heard the same words: the first one keeps them. The same one woken again is still only one
    def two(e, *states: str) -> None:
        names = ["show", "headset"]
        e.hass.data = {assist_satellite.DATA_COMPONENT: Some(entities=[echo(n, Some()) for n in names])}
        e.hass.states = {n: Some(state=s, last_changed_timestamp=1.0) for n, s in zip(names, states, strict=True)}

    async def second(e, real):
        two(e, "listening", "listening")
        real.go.set()
        r = await e.async_process_audio_stream(None, spoken(1))
        assert r.text == "" and r.result is stt.SpeechResultState.SUCCESS

    real, lost = await ears(second)
    assert not real.heard and not lost.await_count, "nothing of it reaches the speech to text"

    # A reply before it is over only now, and Home Assistant calls the Show idle while the user speaks to it: it is still given more time, and still keeps its words
    async def called_idle(e, real):
        two(e, "listening", "idle")
        show = e.hass.data[assist_satellite.DATA_COMPONENT].entities[0]
        show._client = Some(write_event=AsyncMock())
        go_on = asyncio.Event()

        async def talks():
            async for piece in spoken(26, silence=0):
                yield piece
            go_on.set()
            await asyncio.sleep(0.3)
            async for piece in spoken(1, silence=60):
                yield piece

        with patch.object(module, "MicroVad", lambda: Some(Process10ms=lambda piece: 0.99 if piece == tone(6000) else 0.0)):
            run = asyncio.create_task(e.async_process_audio_stream(None, talks()))
            while not real.heard:
                await asyncio.sleep(0.001)
            two_states = {"show": Some(state="idle"), "headset": Some(state="listening", last_changed_timestamp=1.0)}
            e.hass.states = two_states
            async with asyncio.timeout(20):
                await go_on.wait()
            async with asyncio.timeout(5):
                assert (await e.async_process_audio_stream(None, spoken(1))).text == "", "the headset comes second"
            real.go.set()
            assert (await run) is SAID
        assert show._client.write_event.await_count == 1 and real.heard > 2900, real.heard

    await ears(called_idle)

    # A finger on the Show ends it, with the words so far, as a pause does
    async def tap(e, real):
        e.hass.states = {"show": Some(state="listening", last_changed_timestamp=1767.5)}
        real.go.set()
        with patch.object(module, "satellites", lambda _: [Some(entity_id="show")]), patch.object(module, "MicroVad", lambda: Some(Process10ms=lambda _: 0.99)):

            async def on():
                for n in range(6000):
                    if n == 700:
                        tapped[-1][1].set()
                    yield tone(6000)
                    await asyncio.sleep(0)

            assert (await e.async_process_audio_stream(None, on())) is SAID and tapped[-1][0] == 1767500

    real, lost = await ears(tap)
    assert 695 < real.heard < 710 and not lost.await_count, real.heard

    d = Desk(MagicMock(), "0" * 64)
    d._after_hearing = MagicMock()
    d._on_announce({"kind": "enough", "since": 100})  # nobody is listened to
    first, second_one, phone_one = asyncio.Event(), asyncio.Event(), asyncio.Event()
    with d.hearing(100, first):
        with d.hearing():  # a phone, meanwhile
            pass
        for bad in ({"since": 99}, {}, {"since": "100"}, {"since": None}):
            d._on_announce({"kind": "enough", **bad})
        assert not first.is_set(), "a tap on an earlier request, or a broken one"
        d._on_announce({"kind": "enough", "since": 100})
        d._on_announce({"kind": "enough", "since": 100})
        assert first.is_set()
    with d.hearing(200, second_one):
        d._on_announce({"kind": "enough", "since": 100})
        assert not second_one.is_set(), "too late: that request is over, and this is another one"
        d._on_announce({"kind": "enough", "since": 250})
        assert second_one.is_set(), "a second Echo that heard the same words began a little later"
    d._on_announce({"kind": "enough", "since": 300})
    with d.hearing(None, phone_one):
        d._on_announce({"kind": "enough", "since": 300})
    assert not phone_one.is_set() and d._listens is None

    async def again(e, real):
        two(e, "idle", "listening")
        for _ in range(2):
            real.go.set()
            assert (await e.async_process_audio_stream(None, spoken(1))) is SAID

    await ears(again)

    # Switched off in the middle, Home Assistant ends the sound as if the user had finished: half a request is nothing
    async def muted(e, real):
        two(e, "idle", "listening")
        real.go.set()
        run = asyncio.create_task(e.async_process_audio_stream(None, spoken(0.5, silence=0)))
        await asyncio.sleep(0)
        e.hass.data[assist_satellite.DATA_COMPONENT].entities[1].device.is_muted = True
        assert (await run).text == ""

    await ears(muted)

    # Switched off after the user's last word, while the words are written down: the user had said all of it
    async def muted_after(e, real):
        two(e, "listening", "idle")
        run = asyncio.create_task(e.async_process_audio_stream(None, spoken(1)))
        while real.heard < 390:
            await asyncio.sleep(0.001)
        await asyncio.sleep(0.2)
        e.hass.data[assist_satellite.DATA_COMPONENT].entities[0].device.is_muted = True
        real.go.set()
        assert (await run) is SAID

    await ears(muted_after)

    # The headset's wake word goes along, and what was said just before it, so many words. In doubt everything stays: "don't" must not go
    for text, before, left in (
        ("Computer, what sessions are running?", 0, "what sessions are running?"),
        ("Computer Yes", 0, "Yes"),
        ("A computer, no.", 0, "no."),
        ("Commuter, yes.", 0, "yes."),
        ("Good day. Computer, what sessions are running?", 2, "what sessions are running?"),
        ("and go home computer delete the notes", 2, "delete the notes"),
        ("Computer, restart the computer.", 0, "restart the computer."),
        ("Computer.", 0, "Computer."),
        ("Good day. Computer.", 2, "Computer."),
        ("Don't delete the computer folder.", 0, "Don't delete the computer folder."),
        ("Don't delete the computer folder.", 1, "Don't delete the computer folder."),
        ("What is on my computer?", 0, "What is on my computer?"),
        ("Tell website to look at the tests that failed on the other computer.", 2, "Tell website to look at the tests that failed on the other computer."),
        ("What sessions are running?", 3, "What sessions are running?"),
    ):
        assert headset.after_word(text, before, False) == left, text
    assert headset.after_word("Computer.", 0, True) == "", "the user said the word and nothing else: no request"
    ours = Some(host="127.0.0.1", port=1, info=Some(satellite=Some(attribution=Some(name="Talk It Done"))))
    theirs = Some(host="127.0.0.1", port=1, info=Some(satellite=Some(attribution=Some(name=""))))
    said = stt.SpeechResult("Good day. Computer, delete it.", stt.SpeechResultState.SUCCESS)
    for service, along, left in ((ours, {"there": "", "word": "2"}, "delete it."), (ours, {"there": ""}, said.text), (ours, {}, said.text), (theirs, {"word": "2"}, said.text), (None, {"word": "2"}, said.text)):

        async def word(e, real, service=service, along=along, left=left):
            two(e, "idle", "listening")
            e.hass.data[assist_satellite.DATA_COMPONENT].entities[1].service = service
            real.go.set()
            with patch.object(module, "tell", AsyncMock(return_value=along)) as asked, patch(f"{__name__}.SAID", said):
                assert (await e.async_process_audio_stream(None, spoken(1))).text == left
            assert asked.await_count == (service is ours), "no other satellite is asked anything"

        await ears(word)

    # Without any satellite Home Assistant has no list of them: a phone still speaks, and Voice still goes on
    d = Desk(MagicMock(data={}), "0" * 64)
    d._publish = AsyncMock()
    await d.async_control()
    assert d._publish.await_args.args[0] == "control" and d._entity("assist_satellite.show") is None

    async def phone(e, real):
        e.hass.data = {}
        real.go.set()
        assert (await e.async_process_audio_stream(None, spoken(1))) is SAID

    await ears(phone)

    # The Show had finished with the same words before the headset's second look was over: they are sent once. A word the user said after that is new,
    # and so is one after their own last request in the headset, or after a request in which the Show heard nothing
    for first, woke, sent in (("show", 0.6, False), ("show", 0.1, True), ("headset", 0.6, True), ("nothing", 0.6, True)):

        async def slow_look(e, real, first=first, woke=woke, sent=sent):
            real.go.set()
            two(e, *(("idle", "listening") if first == "headset" else ("listening", "idle")))
            e.hass.data[assist_satellite.DATA_COMPONENT].entities[1].service = ours
            with patch.object(module, "tell", AsyncMock(return_value={"there": "", "word": "0", "woke": "0.0"})), patch(f"{__name__}.SAID", stt.SpeechResult("" if first == "nothing" else "Delete it.", stt.SpeechResultState.SUCCESS)):
                await e.async_process_audio_stream(None, spoken(1))
            await asyncio.sleep(0.3)
            two(e, "idle", "listening")
            e.hass.data[assist_satellite.DATA_COMPONENT].entities[1].service = ours
            with patch.object(module, "tell", AsyncMock(return_value={"there": "", "word": "0", "woke": str(woke)})):
                assert (await e.async_process_audio_stream(None, spoken(1))).text == (SAID.text if sent else ""), (first, woke)

        await ears(slow_look)

    # What is told to it and what it answers, over a real connection. Nobody there: nothing is known
    async def answers(reader, writer):
        got.append(await reader.readline())
        writer.write(b'{"type": "pong", "data": {"text": "there word=2 woke=1.5"}}\n')
        await writer.drain()
        writer.close()

    got = []
    server = await asyncio.start_server(answers, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    assert await headset.tell(Some(service=Some(host="127.0.0.1", port=port)), True) == {"there": "", "word": "2", "woke": "1.5"} and b'"ping"' in got[0]
    server.close()
    assert await headset.tell(Some(service=Some(host="127.0.0.1", port=port)), True) == {}

    # An Echo is gone: the Show says the piece it was at, and the rest
    for gone_at, there in ((0, ["One.", "Two.", "Three."]), (1, ["Two.", "Three."])):
        said = {"assist_satellite.headset": [], "assist_satellite.show": []}
        d = Desk(MagicMock(), "0" * 64)
        d.enabled, d.speaker = True, "assist_satellite.show"
        d.hass.async_create_task = asyncio.create_task
        d.hass.states = {n: Some(state="idle") for n in said}
        d._publish, d._wake_button, d._sound = AsyncMock(), lambda _t: None, lambda _t, _m: None

        async def say(target, message, _sound, said=said, gone_at=gone_at):
            if target.endswith("headset") and len(said[target]) == gone_at:
                raise ConnectionResetError
            said[target].append(message)

        d._say = say
        with patch("custom_components.talk_it_done.desk.SPOKEN_S", -1):
            await d.async_speak(Reading(["One.", "Two.", "Three."], "r"), "assist_satellite.headset")
        assert said["assist_satellite.show"] == there, said

    # Its connection broke while it spoke. Home Assistant only sees that no more is played: the piece does not count as spoken
    line = lambda gone=False: Some(_reader=Some(at_eof=lambda: gone))  # noqa: E731
    for after, there in ((None, ["Two.", "Three."]), (line(), ["Two.", "Three."]), (line(gone=True), ["Two.", "Three."]), ("same", [])):
        said, entities = {"assist_satellite.echo": [], "assist_satellite.show": []}, {n: Some(entity_id=n, _client=line()) for n in ("assist_satellite.echo", "assist_satellite.show")}
        d = Desk(MagicMock(), "0" * 64)
        d.enabled, d.speaker = True, "assist_satellite.show"
        d.hass.async_create_task = asyncio.create_task
        d.hass.states = {n: Some(state="idle") for n in said}
        d.hass.data = {assist_satellite.DATA_COMPONENT: Some(entities=entities.values())}
        d._publish, d._wake_button, d._sound = AsyncMock(), lambda _t: None, lambda _t, _m: None

        async def cut(target, message, _sound, said=said, entities=entities, after=after):
            said[target].append(message)
            if target.endswith("echo") and message == "Two." and after != "same":
                entities[target]._client = after

        d._say = cut
        with patch("custom_components.talk_it_done.desk.SPOKEN_S", -1):
            await d.async_speak(Reading(["One.", "Two.", "Three."], "r"), "assist_satellite.echo")
        assert said["assist_satellite.show"] == there, said

    # The headset. What the user asked there is for nobody else: it waits until it is back, and the Show gets no word of it
    async def waits(goes_at=None, back=True, off=False, late=False, gone=False):
        there, said, told, jobs = {"now": {"there": ""} if goes_at is not None else {}}, [], [], []
        entity = Some(entity_id="assist_satellite.headset", _client=line(), service=ours)
        d = Desk(MagicMock(), "0" * 64)
        d.enabled, d.speaker = True, "assist_satellite.show"
        if gone:  # it was there once, before Home Assistant started anew
            d.hass.data = {assist_satellite.DATA_COMPONENT: Some(entities=[entity])}
            d._publish, d.hass.async_create_task = AsyncMock(), asyncio.create_task
            with patch.object(desk_module, "tell", AsyncMock()):
                await d.async_control()
            assert registry.entities["assist_satellite.headset"].options == {"talk_it_done": {"headset": True}}
        d.hass.async_create_task = asyncio.create_task
        d.hass.async_create_background_task = lambda job, _name: jobs.append(asyncio.create_task(job)) or jobs[-1]
        d.hass.states = {n: Some(state="idle") for n in ("assist_satellite.headset", "assist_satellite.show")}
        d.hass.data = {assist_satellite.DATA_COMPONENT: Some(entities=[] if gone else [entity])}
        d._publish, d._wake_button, d._sound = AsyncMock(side_effect=lambda _k, body: told.append(body)), lambda _t: None, lambda _t, _m: None

        async def say(target, message, _sound):
            said.append((target, message))
            if goes_at is not None and len(said) == goes_at + 1 and there["now"]:
                there["now"], entity._client = {}, line()

        async def answers_now(e, voice):
            return there["now"] if e else await headset.tell(e, voice)

        d._say = say
        with (
            patch("custom_components.talk_it_done.desk.SPOKEN_S", -1),
            patch.object(desk_module, "BACK_S", 0.02),
            patch.object(desk_module, "WAITS_S", 0 if late else 60),
            patch.object(desk_module, "tell", answers_now),
            patch.object(desk_module.persistent_notification, "async_create") as note,
        ):
            await d.async_speak(Reading(["One.", "Two."], "r"), "assist_satellite.headset")
            await d.async_speak(Reading(["Other."], "s"), "assist_satellite.headset")
            before = list(said)
            await asyncio.sleep(0.1)
            assert said == before, "nothing while it is away"
            d.enabled = not off
            if off:
                await asyncio.sleep(0.05)
                d.enabled = True
            there["now"] = {"there": ""} if back else {}
            if gone and back:  # its service is there again, and so Home Assistant loads it
                d.hass.data[assist_satellite.DATA_COMPONENT].entities.append(entity)
            await asyncio.sleep(0.2)
            d._waiting.clear()
            await asyncio.gather(*jobs)
            assert not note.called and not [t for t, _ in said if t.endswith("show")]
        waiting = [b["reading"] for b in told if b["state"] == "waits"]
        assert not [b for b in told if "One" in str(b)] and waiting == ["r", "s"], told
        return [m for _, m in before], [m for _, m in said][len(before) :], [b["reading"] for b in told if b["state"] == "responding"]

    assert await waits() == ([], ["One.", "Two.", "Other."], ["r", "r", "s"]), "in order, and its words are not on the Show before"
    assert await waits(goes_at=1) == (["One.", "Two."], ["Two.", "Other."], ["r", "r", "r", "s"]), "from the piece it was at"
    assert await waits(back=False) == ([], [], [])
    registry.entities["assist_satellite.headset"] = Some(options={})
    assert await waits(gone=True) == ([], ["One.", "Two.", "Other."], ["r", "r", "s"]), "Home Assistant started while the headset's service was down: it is still for nobody else"
    assert await waits(gone=True, back=False) == ([], [], []), "and is not there at all: that ends nothing"
    registry.entities.clear()
    assert await waits(off=True) == ([], [], []), "Voice off: gone"
    assert await waits(late=True) == ([], [], []), "half an hour later: gone"

    # Its service was killed in the middle of a reply, and Home Assistant goes on calling it "responding": the Show does not wait for that
    d = Desk(MagicMock(), "0" * 64)
    entity = Some(entity_id="assist_satellite.headset", service=ours)
    d.hass.states = {"assist_satellite.headset": Some(state="responding")}
    d.hass.data = {assist_satellite.DATA_COMPONENT: Some(entities=[entity])}
    d.enabled, d._publish, d._wait = True, AsyncMock(), AsyncMock()
    async with asyncio.timeout(3):
        with patch.object(desk_module, "tell", AsyncMock(return_value={})):
            await d.async_speak(Reading(["One."], "r"), "assist_satellite.headset")
    assert d._wait.await_count == 1

    # Home Assistant says idle while the user speaks: an answer still waits, and the picture on the Show goes on listening
    states = {"s": Some(state="idle")}
    hass = MagicMock(states=states)
    jobs = []
    hass.async_create_background_task = lambda job, _name: jobs.append(asyncio.create_task(job))
    d = Desk(hass, "0" * 64)
    d._publish = AsyncMock()
    with d.hearing():
        await d._tell_ear("s", "idle")
        waits = asyncio.create_task(d._until_quiet("s"))
        await asyncio.sleep(0.5)
        assert not waits.done() and not d._publish.await_count
    await waits
    await asyncio.gather(*jobs)
    assert d._publish.await_args.args[1]["state"] == "idle", "told afterwards, when it is still true"

    # The PC's sign for the voice goes to our own speech program only, not to a phone, another speaker or a notification
    sign, d = "\U000e006c\U000e0069", Desk(MagicMock(), "0" * 64)
    d.enabled = d._online = True
    d._heard = time.monotonic()
    d.hass.loop, d.hass.services.async_call = asyncio.get_running_loop(), AsyncMock()
    d._publish = AsyncMock(side_effect=lambda _topic, body: d._on_reply({"id": body["id"], "speech": f"{sign}Sent.", "pending": body["text"] == "work"}) or body["text"] == "work" and d._on_announce({"request": body["id"], "speech": f"{sign}Done."}))
    assert (await d.async_request("app:1", wait=True, text="hello"))["speech"] == "Sent." and (await d.async_request("app:1", wait=True, text="work"))["speech"] == "Done."
    assert (await d.async_request("assist_satellite.show", text="hello"))["speech"] == f"{sign}Sent."
    await d._say("notify.kitchen", f"{sign}Hello.", None)
    assert d.hass.services.async_call.await_args.args[2]["message"] == "Hello."
    await d._say("assist_satellite.show", f"{sign}Hello.", None)
    assert d.hass.services.async_call.await_args.args[2]["message"] == f"{sign}Hello."
    print("ok")


asyncio.run(main())
