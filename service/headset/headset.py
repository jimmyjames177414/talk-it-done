"""A Bluetooth headset at this PC as a second microphone: a satellite for Home Assistant that speaks the Wyoming protocol, like the
Show. Home Assistant connects to it, and everything behind that (words, the gate, the spoken yes, the answers) is what the Show uses.

windows.py holds the microphone and the loudspeaker. Here is the wake word: a small model hears "computer", then speech to text
looks at that second and a half once more, and only when it reads the word too does Home Assistant get any sound. What was heard
stays in memory, the last three seconds of it. The log has events only, never words.
"""

import argparse
import asyncio
import json
import os
import re
import struct
import subprocess
import sys
import time
from collections import deque
from contextlib import suppress
from pathlib import Path

import numpy as np
from pysilero_vad import SileroVoiceActivityDetector
from wyoming.asr import Transcribe, Transcript
from wyoming.audio import AudioChunk, AudioChunkConverter, AudioStart, AudioStop
from wyoming.client import AsyncTcpClient
from wyoming.error import Error
from wyoming.event import async_read_event, async_write_event
from wyoming.info import Attribution, Describe, Info, Satellite
from wyoming.ping import Ping, Pong
from wyoming.pipeline import PipelineStage, RunPipeline
from wyoming.satellite import PauseSatellite, RunSatellite
from wyoming.snd import Played
from wyoming.tts import Synthesize

HERE = Path(__file__).parent
RATE = 16000
SECOND = RATE * 2  # bytes
PART_S = 0.08
KEEP_S = 3.0  # what is remembered while nobody says the word
WORD_S = 1.5  # up to the moment the first ear has it: the whole word is in there, and little else
LOOK_S = 4.0  # no answer from speech to text by then: it was not the word
BIT_S = 0.06  # of a voice after the word is a request. "Computer" alone leaves 0.03 at most, a short "no" 0.1
SEND_S = 46.0  # a little longer than Home Assistant listens
WRITE_S = 30.0  # and then it writes the words down
SOUND_ENDS_S = 15.0  # Home Assistant sends the rest of a sound that was broken off
EVERY_S = 0.5  # how often it looks whether anything is missing. What follows is counted in looks: a PC that slept has missed nothing
SILENT_S = 2.0  # no sound from Windows in the middle of a request. Home Assistant would take five seconds of that for its end
STATE_S, STARTS_S = 12.0, 40.0  # Windows says every 5 seconds how things are. It needs longer for the first time
VOICE_S = 70.0  # Home Assistant says every 20 seconds that Voice is on; silent this long = off, as for the PC
TOP, MOST, NOTHING = 0.1, 8.0, 0.004  # a quiet voice is made louder, up to here and by no more than this. Below the last: no voice
# Until it has heard anybody speak, the model starts over every 1.6 seconds, and a word that falls into that moment is lost: one in
# five. So two of them listen, half that time apart
EARS, BLINKS_S = 2, 1.6
WORD = re.compile(r"\bcomputers?\b", re.IGNORECASE)
NO_WORDS = "stt-no-text-recognized"  # nothing was said, or the Show already has this request


def log(text: str) -> None:
    print(text, flush=True)


def tones(*steps: tuple[float, float], rate: int = 22050, loud: float = 0.08) -> tuple[int, bytes]:
    """Hertz and seconds, one after the other, each faded in and out."""
    parts = []
    for hertz, seconds in steps:
        t = np.arange(int(rate * seconds)) / rate
        parts.append(np.sin(2 * np.pi * hertz * t) * np.clip(np.minimum(t, seconds - t) / 0.015, 0, 1))
    return rate, (np.concatenate(parts) * loud * 32767).astype("<i2").tobytes()


SOUNDS = {"listens": tones((660, 0.09), (880, 0.11)), "heard": tones((1175, 0.1)), "not sent": tones((440, 0.09), (330, 0.11))}


class Ear:
    """The first ear: a small model that knows one word, and forgives much."""

    def __init__(self, model: Path) -> None:
        import sherpa_onnx

        part = "epoch-12-avg-2-chunk-16-left-64.int8.onnx"
        files = {n: str(model / f"{n}-{part}") for n in ("encoder", "decoder", "joiner")}
        self.model = sherpa_onnx.KeywordSpotter(tokens=str(model / "tokens.txt"), keywords_file=str(HERE / "keyword.txt"), num_threads=1, **files)
        self.fresh()

    def fresh(self) -> None:
        """Forget what was heard."""
        self.recent, self.peaks, self.gain = bytearray(), deque(maxlen=int(KEEP_S / PART_S)), 1.0
        self.begin()

    def begin(self) -> None:
        """Both anew, and apart again."""
        self.streams = [self.model.create_stream() for _ in range(EARS)]
        for i, stream in enumerate(self.streams):
            stream.accept_waveform(RATE, np.zeros(int(RATE * BLINKS_S * i / EARS), np.float32))

    def hears(self, part: bytes) -> bool:
        """Was that the word? It says so about 0.4 seconds after it."""
        x = np.frombuffer(part, "<i2").astype(np.float32) / 32768
        self.peaks.append(float(np.abs(x).max(initial=0)))
        self.recent += part
        del self.recent[: -int(KEEP_S * SECOND)]
        top, found = max(self.peaks), False
        self.gain = min(MOST, max(1.0, TOP / top)) if top > NOTHING else 1.0
        for stream in self.streams:
            stream.accept_waveform(RATE, np.clip(x * self.gain, -1, 1))
            while self.model.is_ready(stream):
                self.model.decode_stream(stream)
                found = bool(self.model.get_result(stream)) or found
        if found:
            self.begin()
        return found


def louder(sound: bytes, gain: float) -> bytes:
    return np.clip(np.frombuffer(sound, "<i2") * gain, -32768, 32767).astype("<i2").tobytes() if gain > 1 else bytes(sound)


def voice_after(clip: bytes, after: bytes) -> float:
    """Seconds of a voice since the first ear had the word. The detector hears the clip first, or it would miss a short "no"."""
    vad, size = SileroVoiceActivityDetector(), SileroVoiceActivityDetector.chunk_bytes()
    sound, first = clip[len(clip) % size :] + after, len(clip) // size
    return sum([vad(sound[i * size : (i + 1) * size]) > 0.5 for i in range(len(sound) // size)][first:]) * size / SECOND


def went_on(text: str, clip: bytes, after: bytes) -> bool:
    """Has the user said more than the word by now? text: what the second look read in the clip. A short "yes" can be over before the
    first ear has the word: then it is in there, and nothing comes after it."""
    return bool(re.search(r"\w", text[WORD.search(text).end() :])) or voice_after(clip, after) >= BIT_S


async def second_look(clip: bytes, port: int) -> str:
    """What the speech to text of this PC reads in it, if the word is there."""
    try:
        async with asyncio.timeout(LOOK_S), AsyncTcpClient("127.0.0.1", port) as stt:
            await stt.write_event(Transcribe(language="en").event())
            await stt.write_event(AudioStart(RATE, 2, 1).event())
            await stt.write_event(AudioChunk(RATE, 2, 1, clip).event())
            await stt.write_event(AudioStop().event())
            while e := await stt.read_event():
                if Transcript.is_type(e.type):
                    text = Transcript.from_event(e).text
                    return text if WORD.search(text) else ""
    except (OSError, TimeoutError, ValueError):
        log("speech to text did not answer, so that counted as nothing")
    return ""


class Windows:
    """The program that has the microphone and the loudspeaker. Started again whenever it ends."""

    def __init__(self, command: list[str], sound, state, over, ended) -> None:
        self.command, self.on_sound, self.on_state, self.on_over, self.on_end = command, sound, state, over, ended
        self.wanted, self.pipe, self.program = False, None, None
        self.silent, self.told = 0.0, False

    def say(self, kind: bytes, body: bytes = b"") -> None:
        if self.pipe:
            with suppress(OSError, RuntimeError):
                self.pipe.write(kind + struct.pack("<I", len(body)) + body)

    def listen(self, on: bool) -> None:
        self.wanted = on
        self.say(b"M", b"1" if on else b"0")

    async def run(self) -> None:
        wait = 2
        while True:
            began = time.monotonic()
            try:
                p = await asyncio.create_subprocess_exec(*self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, cwd="/mnt/c" if os.path.isdir("/mnt/c") else "/")
                self.program, self.pipe, self.silent, self.told = p, p.stdin, 0.0, False
                self.listen(self.wanted)
                while True:
                    head = await p.stdout.readexactly(5)
                    self.got(head[:1], await p.stdout.readexactly(struct.unpack("<I", head[1:])[0]))
            except (OSError, asyncio.IncompleteReadError) as err:
                log(f"the Windows program ended ({type(err).__name__}), again in {wait} s")
            self.program = self.pipe = None
            self.on_end()
            wait = 2 if time.monotonic() - began > 60 else wait
            await asyncio.sleep(wait)
            wait = min(60, wait * 2)

    def got(self, kind: bytes, body: bytes) -> None:
        if kind == b"A":
            self.on_sound(body)
        elif kind == b"T":
            self.silent, self.told = 0.0, True
            self.on_state(json.loads(body))
        elif kind == b"D":
            self.on_over(body == b"1")

    def look(self) -> None:
        self.silent += EVERY_S
        if self.program and self.silent > (STATE_S if self.told else STARTS_S):
            log("the Windows program does not answer any more")
            self.silent = 0.0
            self.pipe.close()  # and that ends it in Windows, should the next line only reach what WSL has of it
            with suppress(ProcessLookupError):
                self.program.kill()


class Playing:
    """A sound that Windows was given."""

    def __init__(self, tone: bool = False, reply: bool = False) -> None:
        self.tone, self.reply = tone, reply  # a tone of our own, or the reply to a request, or else an announcement
        self.cut = False  # by the wake word
        self.whole = asyncio.Event()  # Home Assistant has sent all of it
        self.done = asyncio.Event()  # and knows that it is over


class Headset:
    def __init__(self, ear: Ear, command: list[str], stt_port: int, status: Path | None = None) -> None:
        self.ear, self.stt_port, self.status = ear, stt_port, status
        self.windows = Windows(command, self.sound, self.state, self.over, self.ended)
        self.ha: asyncio.StreamWriter | None = None  # the connection that said run-satellite
        self.room = {"headset": None, "call": None, "music": False, "mic": False}
        self.waking: asyncio.Task | None = None  # from the first ear's yes until the request goes out
        self.held: list[bytes] | None = None  # what the user says meanwhile
        self.asking = 0.0  # since when a request is being sent; 0: none is
        self.silent = 0.0  # since when no sound came
        self.last = ""  # what Home Assistant wants to know of the last request: see asked_by
        self.woke = 0.0  # and when its word was heard: Home Assistant gets the sound only after the second look
        self.voice, self.voice_at = False, 0.0  # Home Assistant's switch, and when it was last told
        self.gain = 1.0
        self.reply = False  # the next sound from Home Assistant is the reply to a request
        self.queue: deque[Playing] = deque()  # what Windows was given, and has not told us the end of
        self.coming: Playing | None = None  # the last sound that Home Assistant began to send
        self.converter, self.tasks = None, set()
        self.top, self.parts, self.written = 0.0, 0, None

    # ---- Home Assistant ----
    def send(self, message, to: asyncio.StreamWriter | None = None) -> None:
        writer = to or self.ha
        if writer and not writer.is_closing():
            self.job(self.write(message.event(), writer))

    async def write(self, event, writer) -> None:
        with suppress(OSError):
            await async_write_event(event, writer)

    def job(self, work) -> asyncio.Task:
        def ended(task: asyncio.Task) -> None:
            self.tasks.discard(task)
            if not task.cancelled() and (err := task.exception()):  # not known where it stands: systemd starts it anew
                log(f"stopped: {type(err).__name__} in {work.__name__}")
                os._exit(1)

        task = asyncio.create_task(work)
        self.tasks.add(task)
        task.add_done_callback(ended)
        return task

    async def client(self, reader, writer) -> None:
        try:
            while e := await async_read_event(reader):
                if Describe.is_type(e.type):
                    by = Attribution(name="Talk It Done", url="")
                    self.send(Info(satellite=Satellite(name="Headset", attribution=by, installed=True, description="A Bluetooth headset at the PC", version="1")), writer)
                elif Ping.is_type(e.type):
                    self.send(Pong(text=self.asked_by(Ping.from_event(e).text)), writer)
                elif RunSatellite.is_type(e.type):
                    if self.ha and self.ha is not writer:
                        self.lost("Home Assistant connected anew")
                    self.ha = writer
                    log("Home Assistant is connected")
                    self.send(Played())  # nothing is: it may still wait for the end of a sound from before, and would hold back every answer
                    self.windows.listen(self.voice)
                    self.tell()
                elif writer is self.ha:
                    self.from_ha(e)
        except (OSError, asyncio.IncompleteReadError, ValueError):
            pass
        finally:
            if writer is self.ha:
                self.lost("Home Assistant went away")
            writer.close()

    def asked_by(self, text: str | None) -> str | None:
        """Talk It Done in Home Assistant says with a ping whether Voice is on, and hears how things are: see tell in its headset.py."""
        if text not in ("voice on", "voice off"):
            return text
        self.voice_at = time.monotonic()
        self.switch(text == "voice on")
        there = self.ha and self.room["headset"] and not self.room["call"]
        return " ".join([*(["there"] if there else []), *([f"{self.last} woke={time.monotonic() - self.woke:.1f}"] if self.last else [])])

    def switch(self, on: bool) -> None:
        """With Voice off the microphone is closed. What is being said in the headset ends by itself, as on the Show."""
        if on == self.voice:
            return
        self.voice = on
        log(f"Voice is {'on' if on else 'off'}")
        if self.asking and not on:
            self.lost("Voice was switched off in the middle of a request")
        self.windows.listen(on and bool(self.ha))
        self.tell()

    async def watch(self) -> None:
        while True:
            await asyncio.sleep(EVERY_S)
            self.look()

    def look(self) -> None:
        self.silent += EVERY_S
        if self.asking and self.silent > SILENT_S:
            self.lost("no more sound comes from Windows")
        if self.voice and time.monotonic() - self.voice_at > VOICE_S:
            self.switch(False)
        self.windows.look()

    def from_ha(self, e) -> None:
        if PauseSatellite.is_type(e.type):
            self.lost("the microphone is switched off in Home Assistant")
        elif Transcribe.is_type(e.type):
            self.job(self.heard(self.asking))
        elif Transcript.is_type(e.type):
            self.asked()
        elif Error.is_type(e.type):
            self.asked()
            self.reply = False
            if (code := Error.from_event(e).code) != NO_WORDS:
                log(f"Home Assistant: {code}")
                self.tone("not sent")
        elif Synthesize.is_type(e.type):
            self.reply = True
        elif AudioStart.is_type(e.type):
            start, reply, self.reply = AudioStart.from_event(e), self.reply, False
            if not self.room["headset"] or self.room["call"]:
                return self.lost("there is no headset to speak in", replied=reply)
            for old in self.queue:
                old.cut = True
            self.coming = Playing(reply=reply)
            self.queue.append(self.coming)
            self.converter = AudioChunkConverter(rate=start.rate, width=2, channels=1)
            self.windows.say(b"S", str(start.rate).encode())
        elif AudioChunk.is_type(e.type):
            if self.converter:
                self.windows.say(b"P", self.converter.convert(AudioChunk.from_event(e)).audio)
        elif AudioStop.is_type(e.type):
            self.windows.say(b"E")
            if self.coming:
                self.coming.whole.set()

    async def heard(self, asking: float) -> None:
        await asyncio.sleep(0.2)
        if asking and asking == self.asking:  # it was not refused
            self.tone("heard")

    def lost(self, why: str, replied: bool = False) -> None:
        """Headset, microphone or Home Assistant is gone. The connection is closed: a sound that just stops would count as the end
        of a request, and half a request would be sent. Home Assistant is back three seconds later."""
        log(f"closed: {why}")
        asking, self.reply = self.asking, False
        self.stop_waking()
        self.asked()
        for p in self.queue:
            replied, p.cut = replied or p.reply and not p.tone, True
        if any(not p.tone for p in self.queue):
            self.windows.say(b"X")
        if replied:  # or it would be "responding" for Home Assistant until the next request
            self.send(Played())
        if asking:
            self.tone("not sent")
        ha, self.ha = self.ha, None
        self.windows.listen(False)
        if ha:
            self.job(self.hang_up(ha))
        self.tell()

    async def hang_up(self, writer) -> None:
        await asyncio.sleep(0)  # what was sent just now goes first
        writer.close()

    # ---- Windows ----
    def state(self, room: dict) -> None:
        was, self.room = self.room, room
        if room == was:
            return
        log(", ".join([room["headset"] or "no headset", *([f"a call: {room['call']}"] if room["call"] else []), *(["music"] if room["music"] else []), f"microphone {'open' if room['mic'] else 'closed'}"]))
        if was["mic"] and not room["mic"]:
            self.stop_waking()
            self.ear.fresh()
            if self.asking:
                self.lost("the microphone closed in the middle of a request")
        if room["mic"] and not was["mic"]:
            self.top, self.parts = 0.0, 0
            if not self.queue:
                self.tone("listens")
        self.tell()

    def over(self, played: bool) -> None:
        """Windows is through with a sound."""
        p = self.queue.popleft() if self.queue else None
        if not p or p.tone:
            return
        if played or p.cut:
            self.job(self.played(p, self.ha))
        else:
            self.lost("the headset went while it spoke", replied=p.reply)

    async def played(self, p: Playing, ha) -> None:
        with suppress(TimeoutError):  # broken off, it is only over once Home Assistant has sent all of that sound
            async with asyncio.timeout(SOUND_ENDS_S):
                await p.whole.wait()
        if ha and ha is self.ha:
            await self.write(Played().event(), ha)
        p.done.set()

    def ended(self) -> None:
        """The Windows program is gone, and with it what it was given."""
        while self.queue:
            self.over(False)
        self.state({"headset": None, "call": None, "music": False, "mic": False})

    def tone(self, name: str) -> None:
        if not self.windows.pipe or any(not p.tone for p in self.queue):  # nobody there would tell its end
            return
        rate, sound = SOUNDS[name]
        self.queue.append(Playing(tone=True))
        for kind, body in ((b"S", str(rate).encode()), (b"P", sound), (b"E", b"")):
            self.windows.say(kind, body)

    def sound(self, part: bytes) -> None:
        """80 ms from the microphone."""
        self.silent = 0.0
        if not self.ha or not self.voice:
            return
        self.level(part)
        if self.asking:
            now = time.monotonic()
            if now - self.asking < SEND_S:
                self.send_sound(part)
            elif now - self.asking > SEND_S + WRITE_S:
                self.lost("no words came from Home Assistant")
        elif self.held is not None:
            self.held.append(part)
        elif self.ear.hears(part):
            self.held = []
            self.waking = self.job(self.wake(bytes(self.ear.recent), self.ear.gain))

    def level(self, part: bytes) -> None:
        """How loud the headset is, once each time it opens: the first thing to look at when it hears nothing."""
        self.parts += 1
        if self.parts <= 375:
            self.top = max(self.top, float(np.abs(np.frombuffer(part, "<i2").astype(np.int32)).max(initial=0)))
            if self.parts == 375:
                log(f"the loudest in the first 30 s: {20 * np.log10(self.top / 32768 + 1e-6):.0f} dB")

    # ---- a request ----
    async def wake(self, before: bytes, gain: float) -> None:
        clip, began = louder(before[-int(WORD_S * SECOND) :], gain), time.monotonic()
        text = await second_look(clip, self.stt_port)
        log(f"{'computer' if text else 'not the word'}: {time.monotonic() - began:.1f} s, louder by {gain:.1f}")
        if not text:
            held, self.held, self.waking = self.held, None, None
            self.ear.recent.clear()
            for part in held:  # the word may be in there
                self.sound(part)
            return
        ha = self.ha
        if p := next((p for p in self.queue if not p.tone), None):  # it speaks: that ends here
            p.cut = True
            self.windows.say(b"X")
            with suppress(TimeoutError):
                async with asyncio.timeout(SOUND_ENDS_S + 1):
                    await p.done.wait()
        if not ha or ha is not self.ha:
            return
        after = b"".join(self.held)
        self.held, self.waking, self.gain, self.asking = None, None, gain, time.monotonic()
        # The word always goes along: a "yes" alone speech to text often does not write down at all, and right after the word its
        # beginning could be cut off. When the user waits, Home Assistant is told how much of the sound is not the user's request yet
        before = before[-int(WORD_S * SECOND) :]
        self.woke, self.last = began, f"word={len(text[: WORD.search(text).start()].split())}"
        if not went_on(text, clip, louder(after, gain)):
            self.last += f" waits={len(before) / SECOND:.2f}"
        self.send(RunPipeline(start_stage=PipelineStage.ASR, end_stage=PipelineStage.TTS))
        self.send_sound(before + after)

    def send_sound(self, sound: bytes) -> None:
        sound = louder(sound, self.gain)
        for i in range(0, len(sound), 2560):
            self.send(AudioChunk(RATE, 2, 1, sound[i : i + 2560]))

    def asked(self) -> None:
        """The request is over, whatever became of it."""
        if self.asking:
            self.asking = 0.0
            self.ear.fresh()

    def stop_waking(self) -> None:
        if self.waking:
            self.waking.cancel()
        self.waking = self.held = None

    # ---- for scripts/doctor ----
    def tell(self) -> None:
        now = {"homeAssistant": bool(self.ha), "voice": self.voice, **self.room}
        if self.status and now != self.written:
            tmp = self.status.with_suffix(".tmp")
            with suppress(OSError):  # no room on the disk: the headset goes on
                tmp.write_text(json.dumps({"at": round(time.time() * 1000), **now}))
                tmp.replace(self.status)
                self.written = now


async def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument("--port", type=int, default=16701)
    a.add_argument("--stt-port", type=int, default=10300)
    a.add_argument("--model", type=Path, required=True)
    a.add_argument("--config", type=Path, help="headset.json: whose names may be used")
    a.add_argument("--status", type=Path)
    a.add_argument("--python", help="python.exe of Windows")
    a.add_argument("--packages", help="the folder with what windows.py needs")
    a.add_argument("--pretend", help="for the tests: a Python program that takes the place of windows.py")
    o = a.parse_args()
    if o.pretend:
        command = [sys.executable, "-u", o.pretend]
    else:
        there = lambda p: subprocess.run(["wslpath", "-w", str(p)], capture_output=True, text=True, check=True).stdout.strip()  # noqa: E731
        command = [o.python, "-u", there(HERE / "windows.py"), there(o.packages), *json.loads(o.config.read_text())["headsets"]]
    h = Headset(Ear(o.model), command, o.stt_port, o.status)
    h.tell()
    server = await asyncio.start_server(h.client, "127.0.0.1", o.port)
    log(f"ready on port {o.port}")
    async with server:
        h.job(h.watch())
        await h.windows.run()


if __name__ == "__main__":
    asyncio.run(main())
