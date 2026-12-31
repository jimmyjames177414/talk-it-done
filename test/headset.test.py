"""The headset: when its microphone may be open, and what Home Assistant gets. Run by test/headset.test.mjs, without a headset,
without Windows and without the model: a loud tone is the wake word here."""

import asyncio
import json
import pathlib
import struct
import subprocess
import sys
import tempfile
import time
from array import array
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "service/headset"))
import headset  # noqa: E402
import windows  # noqa: E402
from wyoming.asr import Transcribe, Transcript  # noqa: E402
from wyoming.audio import AudioChunk, AudioStart, AudioStop  # noqa: E402
from wyoming.error import Error  # noqa: E402
from wyoming.event import async_read_event, async_write_event  # noqa: E402
from wyoming.info import Describe  # noqa: E402
from wyoming.ping import Ping  # noqa: E402
from wyoming.satellite import PauseSatellite, RunSatellite  # noqa: E402
from wyoming.tts import Synthesize  # noqa: E402

LAPTOP = ("Microphone Array (Laptop)", "Speakers (Laptop)")


# ---- windows.py: its rules, with a clock of our own ----
class Clock:
    now = 100.0

    def monotonic(self) -> float:
        return self.now


class Device:
    def __init__(self, system, name: str) -> None:
        self.system, self.name = system, name
        system.open.append(name)

    def close(self) -> None:
        self.system.open.remove(self.name)


class System:
    def __init__(self) -> None:
        self.names, self.who, self.music, self.open, self.quiet, self.fails = ["Blue Buds"], [], False, [], False, False

    def users(self):
        return self.who

    def devices(self):
        if self.fails:
            raise OSError
        return [LAPTOP[0], *(f"Headset ({n})" for n in self.names)], [LAPTOP[1], *(f"Headphones ({n})" for n in self.names)]

    def plays(self, _name):
        return self.music

    def microphone(self, name, got):
        self.got = got
        return Device(self, name)

    def loudspeaker(self, name, _rate, pull):
        self.pull = pull
        return Device(self, name)


def rules() -> None:
    def room(names=("Blue Buds", "Red Buds"), wanted=True):
        system, sent = System(), []
        r = windows.Room(system, list(names), lambda kind, body: sent.append((kind, body)))
        r.take(b"M", b"1" if wanted else b"0")
        return system, sent, r

    def go(r, seconds: float) -> None:
        for _ in range(round(seconds / 0.05)):
            clock.now += 0.05
            if "Headset (Blue Buds)" in r.system.open and not r.system.quiet:
                r.system.got(b"\1\0" * 800)
            r.tick()

    told = lambda sent: [json.loads(b) for k, b in sent if k == b"T"]  # noqa: E731
    clock = Clock()
    with patch.object(windows, "time", clock):
        system, sent, r = room()
        go(r, 1)
        assert system.open == ["Headset (Blue Buds)"] and told(sent)[-1] == {"headset": "Blue Buds", "call": None, "music": False, "mic": True}
        assert {len(b) for k, b in sent if k == b"A"} == {2560}, "80 ms each"

        # A call: closed at the next look, whatever is played is dropped, and no sound goes into it
        r.take(b"S", b"22050")
        assert "Headphones (Blue Buds)" in system.open
        system.who = ["Teams"]
        go(r, 0.3)
        assert not system.open and (b"D", b"0") in sent and told(sent)[-1]["call"] == "Teams"
        sent.clear()
        r.take(b"S", b"22050")
        r.take(b"P", b"\1\0")
        r.take(b"E", b"")
        assert not system.open and [s for s in sent if s[0] == b"D"] == [(b"D", b"0")]
        go(r, 20)
        system.who = []
        go(r, 1.5)
        assert not system.open, "a program may let go of it for a moment"
        go(r, 1)
        assert system.open
        system.who = ["Teams"]
        r.close_mic()
        r.tick()
        assert not system.open, "it looks again before it opens"
        system.who = []
        go(r, 3)

        # Music closes it, a ping does not, and it waits five seconds after the last sound
        system.music = True
        go(r, 1)
        system.music = False
        go(r, 3)
        assert system.open
        system.music = True
        go(r, 3.2)
        assert not system.open and told(sent)[-1]["music"]
        r.take(b"S", b"22050")
        assert system.open == ["Headphones (Blue Buds)"], "an answer may be heard over music"
        r.take(b"X", b"")
        system.music = False
        go(r, 4)
        assert not system.open
        n = len(told(sent))
        go(r, 3)
        assert system.open == ["Headset (Blue Buds)"] and [t["mic"] for t in told(sent)[n:]].count(False) <= 1, "opened once"

        # Played to its end
        sent.clear()
        r.take(b"S", b"22050")
        r.take(b"P", b"\1\0" * 1000)
        assert system.pull(600) == b"\1\0" * 600 and system.pull(600) == b"\1\0" * 400 + b"\0\0" * 200
        go(r, 1)
        assert (b"D", b"1") not in sent, "there may come more"
        r.take(b"E", b"")
        system.pull(600)
        go(r, 0.5)
        assert (b"D", b"1") in sent and "Headphones (Blue Buds)" not in system.open

        # Gone: no sound, though Windows still lists it. And out of the list
        system.quiet = True
        go(r, 1.2)
        assert not system.open
        go(r, 2.2)
        assert system.open, "tried again"
        system.quiet = False
        system.names = []
        go(r, 1.1)
        assert not system.open and told(sent)[-1]["headset"] is None
        system.names = ["acme Red Buds 5"]
        go(r, 1.1)
        assert system.open == ["Headset (acme Red Buds 5)"]
        system.fails = True
        go(r, 1.1)
        assert not system.open, "not known is as good as not there"

        # Never the laptop's own, whatever headset.json says, and never when nobody asked for it
        for names in ([], [""], ["  "], ["AirPods"]):
            system, sent, r = room(names)
            go(r, 3)
            r.take(b"S", b"22050")
            assert not system.open, names
        system, sent, r = room(wanted=False)
        go(r, 3)
        assert not system.open
        r.take(b"M", b"1")
        go(r, 0.1)
        assert system.open
        r.take(b"M", b"0")
        r.tick()
        assert not system.open


# ---- headset.py: what Home Assistant gets ----
TONE, QUIET, SPEECH = (array("h", [v, -v] * 640).tobytes() for v in (20000, 0, 3000))


class Ear:
    def __init__(self) -> None:
        self.fresh()

    def fresh(self) -> None:
        self.recent, self.gain = bytearray(), 1.0

    def hears(self, part: bytes) -> bool:
        self.recent += part
        return part == TONE


class HomeAssistant:
    """Its end of the connection."""

    def __init__(self) -> None:
        self.events, self.closed = [], False

    async def connect(self, port: int, run: bool = True):
        self.reader, self.writer = await asyncio.open_connection("127.0.0.1", port)
        self.reading = asyncio.create_task(self.read())
        if run:
            await self.send(RunSatellite(), Describe())
        return self

    async def read(self) -> None:
        while e := await async_read_event(self.reader):
            self.events.append(e)
        self.closed = True

    async def send(self, *messages) -> None:
        for m in messages:
            await async_write_event(m.event(), self.writer)
        await asyncio.sleep(0.03)

    def types(self) -> list[str]:
        t = [e.type for e in self.events]
        return [k for k, last in zip(t, [None, *t]) if k != last]

    def sound(self) -> bytes:
        return b"".join(e.payload for e in self.events if e.type == "audio-chunk")


OPEN = {"headset": "Blue Buds", "call": None, "music": False, "mic": True}


async def satellite() -> None:
    looked, answer = [], {"text": " Computer.", "wait": 0.05}

    async def stt(reader, writer):  # the second look
        while e := await async_read_event(reader):
            if e.type == "audio-chunk":
                looked.append(e.payload)
            if e.type == "audio-stop":
                await asyncio.sleep(answer["wait"])
                await async_write_event(Transcript(text=answer["text"]).event(), writer)

    words = await asyncio.start_server(stt, "127.0.0.1", 0)
    stt_port = words.sockets[0].getsockname()[1]

    async def new(state=OPEN, port=stt_port):
        h, said = headset.Headset(Ear(), [], port), []
        h.windows.say, h.windows.pipe = lambda kind, body=b"": said.append((kind, body)), object()
        h.asked_by("voice on")
        said.clear()
        server = await asyncio.start_server(h.client, "127.0.0.1", 0)
        ha = await HomeAssistant().connect(server.sockets[0].getsockname()[1])
        h.state(dict(state))
        for _ in range(len(h.queue)):
            h.over(True)
        h.port = server.sockets[0].getsockname()[1]
        return h, ha, said

    async def hear(h, *parts: bytes, wait: float = 0.15) -> None:
        for p in parts:
            h.sound(p)
        await asyncio.sleep(wait)

    tones = {body: name for name, (_, body) in headset.SOUNDS.items()}
    heard = lambda said: [tones[b] for k, b in said if k == b"P" and b in tones]  # noqa: E731

    # The microphone is only wanted while Home Assistant is there and not muted; any other connection may ask what this is
    h, ha, said = await new()
    assert said[0] == (b"M", b"1") and heard(said) == ["listens"] and ha.types() == ["played", "info"] and ha.events[1].data["satellite"]["name"] == "Headset", "nothing is being played: Home Assistant may still wait for the end of a sound"
    other = await HomeAssistant().connect(h.port, run=False)
    await other.send(Describe(), Ping(text="x"))
    assert other.types() == ["info", "pong"] and not ha.closed
    other.writer.close()
    await asyncio.sleep(0.03)
    assert said[-1][0] != b"M", "that one was not Home Assistant's"
    await ha.send(PauseSatellite())
    assert said[-1] == (b"M", b"0") and ha.closed
    await hear(h, TONE)
    assert h.held is None, "nobody listens"

    # The word goes along, and all that came since then. Did the user go on? A short "no" is over soon, or before the first ear has the word
    voice = lambda s: patch.object(headset, "voice_after", lambda _clip, _after: s)  # noqa: E731
    for text, s, last in (("Computer.", 0.1, "word=0"), ("Computer. No.", 0.0, "word=0"), ("Good day. Computer", 0.1, "word=2"), ("Computer.", 0.0, "word=0 waits=1.50"), ("Computer.", 0.03, "word=0 waits=1.50")):
        h, ha, said = await new()
        answer["text"] = text
        with voice(s):
            await hear(h, *[QUIET] * 40, TONE, *[SPEECH] * 10)
        assert len(ha.sound()) == 10 * 2560 + 48000 and ha.sound().endswith(TONE + SPEECH * 10) and h.last == last, (text, s, h.last)
    answer["text"] = " Computer."
    h, ha, said = await new()
    await hear(h, *[QUIET] * 40, SPEECH, TONE, *[SPEECH] * 3, wait=0)
    with voice(0.5):
        await asyncio.sleep(0.15)
    assert ha.types() == ["played", "info", "run-pipeline", "audio-chunk"] and len(looked[-1]) == 48000
    assert ha.sound().endswith(SPEECH + TONE + SPEECH * 3) and len(ha.sound()) == 48000 + 3 * 2560
    await hear(h, SPEECH)
    assert len(ha.sound()) == 48000 + 4 * 2560
    await ha.send(Transcribe())
    await asyncio.sleep(0.25)
    assert heard(said)[-1] == "heard"
    h.over(True)
    await ha.send(Transcript(text="what sessions are running"))
    n = len(ha.events)
    await hear(h, SPEECH)
    assert len(ha.events) == n, "it has the words: nothing more is sent"

    # The answer, and that it was played
    await ha.send(Synthesize(text="Two."), AudioStart(22050, 2, 1), AudioChunk(22050, 2, 1, b"\1\0" * 100))
    assert said[-2:] == [(b"S", b"22050"), (b"P", b"\1\0" * 100)]
    await ha.send(AudioStop())
    assert said[-1] == (b"E", b"") and ha.types()[-1] != "played"
    h.over(True)
    await asyncio.sleep(0.03)
    assert ha.types()[-1] == "played"

    # The word in the middle of an answer: it ends, once Home Assistant has sent the rest of it, and then the request goes out
    await ha.send(AudioStart(22050, 2, 1), AudioChunk(22050, 2, 1, b"\1\0" * 100))
    n = len(ha.events)
    await hear(h, TONE, QUIET, SPEECH)
    assert said[-1] == (b"X", b"") and len(ha.events) == n
    h.over(False)
    await hear(h, SPEECH)
    assert len(ha.events) == n and not ha.closed
    await ha.send(AudioStop())
    await asyncio.sleep(0.05)
    assert [e.type for e in ha.events[n:]][:3] == ["played", "run-pipeline", "audio-chunk"] and ha.sound().endswith(QUIET + SPEECH * 2)

    # Refused, because the Show has it: no sound at all. Another error is told
    before = heard(said)
    await ha.send(Transcribe(), Error(text="", code=headset.NO_WORDS))
    await asyncio.sleep(0.25)
    assert heard(said) == before and not h.asking
    await ha.send(Error(text="", code="tts-failed"))
    assert heard(said)[-1] == "not sent"

    # Not the word after all: nothing goes out, and what was said meanwhile is listened to again
    h, ha, said = await new()
    answer["text"] = "The commuter train."
    n = len(looked)
    await hear(h, TONE, QUIET, TONE, SPEECH, wait=0.3)
    assert ha.types() == ["played", "info"] and len(looked) == n + 2 and h.held is None
    answer["text"], answer["wait"] = "Computer.", 5
    with patch.object(headset, "LOOK_S", 0.1):
        await hear(h, TONE)
        assert ha.types() == ["played", "info"] and h.held is None, "speech to text hangs"
    answer["wait"] = 0.05
    h.stt_port = 1
    await hear(h, TONE)
    assert ha.types() == ["played", "info"] and h.held is None, "speech to text is not there"

    # The microphone closes: before the request nothing went out, in the middle the connection closes, without an audio-stop
    for why in ({**OPEN, "mic": False, "headset": None}, {**OPEN, "mic": False, "call": "Teams"}, {**OPEN, "mic": False, "music": True}):
        h, ha, said = await new()
        await hear(h, TONE, wait=0)
        h.state(why)
        await asyncio.sleep(0.15)
        assert ha.types() == ["played", "info"] and not ha.closed
        h.state(dict(OPEN))
        h.over(True)
        await hear(h, TONE)
        await hear(h, SPEECH)
        assert h.asking
        h.state(why)
        await asyncio.sleep(0.05)
        assert ha.closed and ha.types()[-1] == "audio-chunk" and heard(said)[-1] == "not sent" and said[-1] == (b"M", b"0")
        # and it is there again for the next connection
        ha = await HomeAssistant().connect(h.port)
        assert said[-1] == (b"M", b"1")

    # Nobody can hear the answer: the connection closes, so that the Show says it. After a reply Home Assistant needs to know that it is over
    for state in ({**OPEN, "mic": False, "headset": None}, {**OPEN, "mic": False, "call": "Teams"}):
        for reply in (False, True):
            h, ha, said = await new(state)
            await ha.send(*([Synthesize(text="Two.")] if reply else []), AudioStart(22050, 2, 1))
            assert ha.closed and (ha.types()[-1] == "played") == reply and b"S" not in [k for k, _ in said]
    # It goes while it speaks: the same, and an announcement is not said to have been played
    h, ha, said = await new()
    await ha.send(AudioStart(22050, 2, 1), AudioChunk(22050, 2, 1, b"\1\0"), AudioStop())
    h.over(False)
    await asyncio.sleep(0.05)
    assert ha.closed and ha.types().count("played") == 1
    # and so when the Windows program ends
    h, ha, said = await new()
    await ha.send(AudioStart(22050, 2, 1), AudioChunk(22050, 2, 1, b"\1\0"), AudioStop())
    h.ended()
    await asyncio.sleep(0.05)
    assert ha.closed and ha.types().count("played") == 1 and not h.queue
    # What the program was given last never got its end: the next one's first sound must not be taken for it
    h, ha, said = await new()
    await hear(h, TONE)
    assert h.asking
    h.windows.pipe = None
    h.ended()
    await asyncio.sleep(0.05)
    assert ha.closed and not h.queue
    h.windows.pipe = object()
    ha = await HomeAssistant().connect(h.port)
    h.state(dict(OPEN))
    h.over(True)
    await ha.send(AudioStart(22050, 2, 1), AudioChunk(22050, 2, 1, b"\1\0"), AudioStop())
    h.over(True)
    await asyncio.sleep(0.05)
    assert ha.types()[-1] == "played", "one sound, one end"

    # Windows sends nothing any more, in the middle of a request: the connection closes long before Home Assistant takes that for its end
    h, ha, said = await new()
    await hear(h, TONE)
    for _ in range(4):
        h.look()
    assert h.asking, "two seconds are nothing yet"
    await hear(h, SPEECH, wait=0)
    h.look()
    assert h.asking, "and a sound starts that anew"
    for _ in range(4):
        h.look()
    await asyncio.sleep(0.05)
    assert not h.asking and ha.closed and ha.types()[-1] == "audio-chunk" and heard(said)[-1] == "not sent"

    # Voice: until it is said to be on, the microphone is closed. Off, or not heard of for long: closed, and nothing is looked for
    h, ha, said = await new()
    said.clear()
    ping = await HomeAssistant().connect(h.port, run=False)
    say = lambda text: ping.send(Ping(text=text))  # noqa: E731
    pong = lambda: ping.events[-1].data["text"]  # noqa: E731
    await say("voice on")
    assert pong() == "there" and not said, "nothing new"
    await say("voice off")
    assert said == [(b"M", b"0")] and not ha.closed
    await hear(h, TONE)
    assert h.held is None and ha.types() == ["played", "info"]
    await say("voice on")
    assert said[-1] == (b"M", b"1")
    await hear(h, TONE)
    await hear(h, SPEECH)
    assert h.asking
    await say("voice off")
    await asyncio.sleep(0.05)
    assert ha.closed and ha.types()[-1] == "audio-chunk" and said[-1] == (b"M", b"0"), "half a request is not sent"
    ha = await HomeAssistant().connect(h.port)
    assert said[-1] == (b"M", b"0"), "a new connection does not open it"
    await say("voice on")
    h.voice_at -= headset.VOICE_S + 1
    h.look()
    assert not h.voice and said[-1] == (b"M", b"0")
    fresh = headset.Headset(Ear(), [], stt_port)
    fresh.windows.say = lambda kind, body=b"": said.append((kind, body))
    server = await asyncio.start_server(fresh.client, "127.0.0.1", 0)
    await HomeAssistant().connect(server.sockets[0].getsockname()[1])
    assert said[-1] == (b"M", b"0"), "nor does a service that has only just started"

    # What it says of itself: whether an answer can be heard, and whether the word is in what it sent
    await say("voice on")
    h.state({**OPEN, "mic": False, "music": True})
    await say("voice on")
    assert "there" in pong()
    for state in ({**OPEN, "headset": None, "mic": False}, {**OPEN, "call": "Teams", "mic": False}):
        h.state(state)
        await say("voice on")
        assert "there" not in pong()
    h.state(dict(OPEN))
    h.over(True)
    for text, s, words in ((" Computer.", 0.5, ["there", "word=0"]), ("Good day. Computer", 0.5, ["there", "word=2"]), (" Computer.", 0.0, ["there", "word=0", "waits=0.08"])):
        answer["text"] = text
        with voice(s):
            await hear(h, TONE)
        await say("voice on")
        *first, woke = pong().split()
        assert first == words and 0.1 < float(woke.removeprefix("woke=")) < 1, "from the moment it heard the word, not from the end of the second look"
        await ha.send(Transcript(text="x"))

    # No room on the disk: it goes on, and says it later
    with tempfile.TemporaryDirectory() as d:
        h.status = pathlib.Path(d) / "gone" / "headset.json"
        h.state({**OPEN, "music": True})
        h.status.parent.mkdir()
        h.tell()
        assert json.loads(h.status.read_text())["voice"] is True

    # Music does not keep an answer away
    h, ha, said = await new({**OPEN, "mic": False, "music": True})
    await ha.send(AudioStart(22050, 2, 1))
    assert not ha.closed and said[-1] == (b"S", b"22050")


def quiet(sound: bytes, gain: float) -> None:
    assert headset.louder(sound, gain) == array("h", [6000, -6000] * 640).tobytes()


async def hangs() -> None:
    """A program that says one thing and then nothing, ended and started again. One that goes on saying it is left alone."""
    for every, ended in ((60, True), (0.05, False)):
        said, ends = [], []
        body = json.dumps(OPEN).encode()
        code = f"import sys, time\nwhile True:\n sys.stdout.buffer.write({b'T' + struct.pack('<I', len(body)) + body!r}); sys.stdout.flush(); time.sleep({every})"
        w = headset.Windows([sys.executable, "-c", code], None, said.append, None, lambda ends=ends: ends.append(len(said)))
        real = asyncio.sleep
        with patch.object(headset, "STATE_S", 1.0), patch.object(headset.asyncio, "sleep", lambda s: real(s / 10)):
            job = asyncio.create_task(w.run())
            for _ in range(40):
                await real(0.05)
                w.look()
        assert bool(ends) == ended, (every, ends)
        program = w.program
        job.cancel()
        if program:
            program.kill()
            await program.wait()


def watched() -> None:
    """windows.py ends itself when a call to a device does not come back."""
    code = """import sys, time, windows
class System:
    def users(self): time.sleep(float(sys.argv[1])); return []
    def devices(self): return [], []
    def plays(self, name): return False
windows.HUNG_S = 1
windows.main(System(), ["Blue Buds"])"""
    for hangs_s, code_is in (("60", 4), ("0.01", None)):
        p = subprocess.Popen([sys.executable, "-B", "-c", code, hangs_s], stdin=subprocess.PIPE, stdout=subprocess.PIPE, cwd=pathlib.Path(windows.__file__).parent)
        for _ in range(50):
            time.sleep(0.1)
            if p.poll() is not None:
                break
        assert p.poll() == code_is, (hangs_s, p.poll())
        p.kill()


rules()
watched()
asyncio.run(hangs())
quiet(SPEECH, 2.0)
asyncio.run(satellite())
print("ok")
