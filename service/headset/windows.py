"""The microphone and the loudspeaker of a Bluetooth headset, for headset.py. Windows Python runs this, WSL starts it and talks to
it over stdin and stdout. It decides by itself when the microphone has to be closed: while another program uses a microphone (a
call), and while another program plays in the headset (music). It keeps no sound and writes no file.
  python.exe -u windows.py <folder with the packages> <name of a headset> [<another> ...]

Both ways: one letter, the length in 4 bytes, the body.
  in   M  1 or 0: may the microphone be open    S  rate: a sound begins    P  its samples    E  that was all of it    X  drop it
  out  A  80 ms from the microphone, 16 kHz     T  how things are, JSON    D  that sound is over: 1 played to its end, 0 not
All samples are 16 bit, one channel. Each S gets one D.
"""

import json
import os
import queue
import struct
import sys
import threading
import time

RATE = 16000
PART = RATE * 2 * 80 // 1000  # bytes: 80 ms
STEP_S = 0.05
USERS_S = 0.25  # how often it looks who uses a microphone
DEVICES_S = 1.0  # and what there is, and what plays
CALL_OVER_S = 2  # without anybody else on a microphone
MUSIC_S = 2  # of sound from another program: shorter is a ping
MUSIC_OVER_S = 5
OPENS_S = 5  # Bluetooth takes its time until the first sound comes
SILENT_S = 1  # no sound at all from an open microphone, or for a loudspeaker: the headset is gone
AGAIN_S = 2
TELL_S = 5
TAIL_S = 0.3  # what Windows still has when the last sample was fetched
LOUD = 0.001
HUNG_S = 6  # a call to a device that does not come back: this program ends, or the microphone would stay open into a call


def names_of(words: list[str]) -> list[str]:
    """Too short a name would fit the laptop's own microphone too."""
    return [w for w in words if len(w.strip()) >= 3]


class Sound:
    """One sound on its way to the loudspeaker. pull() is called by the sound system's own thread."""

    def __init__(self) -> None:
        self.lock, self.data, self.whole = threading.Lock(), bytearray(), False
        self.pulled, self.empty_at, self.device = time.monotonic(), None, None

    def pull(self, frames: int) -> bytes:
        with self.lock:
            self.pulled = time.monotonic()
            part = bytes(self.data[: frames * 2])
            del self.data[: frames * 2]
            if self.whole and not self.data and self.empty_at is None:
                self.empty_at = self.pulled
        return part.ljust(frames * 2, b"\0")


class Room:
    """The rules. `system` is Windows, or in the tests something that pretends to be."""

    def __init__(self, system, names: list[str], send) -> None:
        self.system, self.names, self.send = system, names_of(names), send
        self.wanted = False
        self.headset = None  # (name, microphone, loudspeaker)
        self.call, self.call_seen = None, 0.0
        self.music, self.sound_since, self.sound_seen = False, None, 0.0
        self.mic, self.heard, self.rest = None, 0.0, bytearray()
        self.sound: Sound | None = None
        self.retry = self.next_users = self.next_devices = self.next_tell = 0.0
        self.told = self.trouble = None
        self.ticks = 0

    # ---- the microphone ----
    def got(self, part: bytes) -> None:
        """From the sound system's own thread."""
        self.heard = time.monotonic()
        self.rest += part
        while len(self.rest) >= PART:
            self.send(b"A", bytes(self.rest[:PART]))
            del self.rest[:PART]

    def close_mic(self) -> None:
        mic, self.mic = self.mic, None
        if mic:
            mic.close()
        self.rest.clear()

    def look_users(self, now: float) -> None:
        others = self.system.users()
        if others:
            self.call, self.call_seen = others[0], now
        elif self.call and now - self.call_seen >= CALL_OVER_S:
            self.call = None

    def look_devices(self, now: float) -> None:
        try:
            found = self.find()
            plays, trouble = bool(found) and self.system.plays(found[0]), None
        except Exception as err:  # noqa: BLE001  a device that goes while it is looked at. Not known is as good as not there
            found, plays, trouble = None, False, type(err).__name__
        if trouble and trouble != self.trouble:
            print(f"Windows did not say which devices there are: {trouble}", file=sys.stderr, flush=True)
        self.trouble = trouble
        # The loudspeaker may get another name when the microphone opens: that is no other headset
        if (found and found[:2]) != (self.headset and self.headset[:2]):
            self.close_mic()
            self.drop()
            self.music, self.sound_since = False, None
        self.headset = found
        if plays:
            self.sound_seen = now
            self.sound_since = self.sound_since or now
            self.music = self.music or now - self.sound_since >= MUSIC_S
        else:
            self.sound_since = None
            self.music = self.music and now - self.sound_seen < MUSIC_OVER_S

    def find(self) -> tuple[str, str, str] | None:
        mics, speakers = self.system.devices()
        for name in self.names:
            mic = next((d for d in mics if name.lower() in d.lower()), None)
            mine = sorted((d for d in speakers if name.lower() in d.lower()), key=lambda d: not d.startswith("Headset"))
            if mic and mine:
                return name, mic, mine[0]
        return None

    def tick(self) -> None:
        now = time.monotonic()
        if now >= self.next_users:
            self.next_users = now + USERS_S
            self.look_users(now)
        if self.call:  # before anything that may take longer
            self.close_mic()
            self.drop()
        if now >= self.next_devices:
            self.next_devices = now + DEVICES_S
            self.look_devices(now)
        now = time.monotonic()
        may = self.wanted and self.headset and not self.call and not self.music
        if self.mic and (not may or now - self.heard > SILENT_S):
            self.close_mic()
            self.retry = now + AGAIN_S if may else 0.0
        elif not self.mic and may and now >= self.retry:
            self.look_users(now)
            if not self.call:
                self.open_mic()
        self.look_sound(now)
        self.tell(now)
        self.ticks += 1

    def open_mic(self) -> None:
        self.heard = time.monotonic() + OPENS_S - SILENT_S
        try:
            self.mic = self.system.microphone(self.headset[1], self.got)
        except Exception as err:  # noqa: BLE001  gone in this very moment, or taken by a program that wants it alone
            print(f"the microphone did not open: {type(err).__name__}", file=sys.stderr, flush=True)
            self.retry = time.monotonic() + AGAIN_S

    # ---- the loudspeaker ----
    def begin(self, rate: int) -> None:
        self.drop()
        self.sound = Sound()
        if not self.headset or self.call:
            return self.drop()
        try:
            self.sound.device = self.system.loudspeaker(self.headset[2], rate, self.sound.pull)
        except Exception as err:  # noqa: BLE001
            print(f"the loudspeaker did not open: {type(err).__name__}", file=sys.stderr, flush=True)
            self.drop()

    def drop(self, played: bool = False) -> None:
        sound, self.sound = self.sound, None
        if sound:
            if sound.device:
                sound.device.close()
            self.send(b"D", b"1" if played else b"0")

    def look_sound(self, now: float) -> None:
        s = self.sound
        if s and s.empty_at is not None and now - s.empty_at >= TAIL_S:
            self.drop(played=True)
        elif s and now - s.pulled > OPENS_S:
            self.drop()

    # ---- what WSL says, and what it is told ----
    def take(self, kind: bytes, body: bytes) -> None:
        if kind == b"M":
            self.wanted = body == b"1"
        elif kind == b"S":
            self.begin(int(body))
        elif kind == b"X":
            self.drop()
        elif self.sound and kind in (b"P", b"E"):
            with self.sound.lock:
                self.sound.data += body if kind == b"P" else b""
                self.sound.whole = self.sound.whole or kind == b"E"

    def tell(self, now: float) -> None:
        state = {"headset": self.headset and self.headset[0], "call": self.call, "music": self.music, "mic": bool(self.mic)}
        if state != self.told or now >= self.next_tell:
            self.told, self.next_tell = state, now + TELL_S
            self.send(b"T", json.dumps(state).encode())

    def close(self) -> None:
        self.close_mic()
        self.drop()


class Windows:
    """The real one."""

    KEY = r"Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone"

    def __init__(self) -> None:
        sys.coinit_flags = 0  # or pycaw fails with "Cannot change thread mode"
        import miniaudio
        import winreg
        from pycaw.api.audiopolicy import IAudioSessionControl2
        from pycaw.constants import DEVICE_STATE, EDataFlow
        from pycaw.pycaw import AudioUtilities, IAudioMeterInformation

        self.audio, self.registry = miniaudio, winreg
        self.tools, self.control, self.meter = AudioUtilities, IAudioSessionControl2, IAudioMeterInformation
        self.render, self.active = EDataFlow.eRender.value, DEVICE_STATE.ACTIVE.value
        self.own = sys.executable.replace("\\", "#").lower()
        self.back = [miniaudio.Backend.WASAPI]
        self.ids: dict[tuple[str, str], object] = {}
        self.known: dict[str, str] = {}  # the name of each loudspeaker, by its id: reading it takes long

    def users(self) -> list[str]:
        """Programs that use a microphone now, whichever one."""
        reg, found = self.registry, []
        for path in (self.KEY, self.KEY + r"\NonPackaged"):
            with reg.OpenKey(reg.HKEY_CURRENT_USER, path) as key:
                for i in range(reg.QueryInfoKey(key)[0]):
                    name = reg.EnumKey(key, i)
                    if name.lower() == self.own:
                        continue
                    try:
                        with reg.OpenKey(key, name) as one:
                            began, ended = (reg.QueryValueEx(one, v)[0] for v in ("LastUsedTimeStart", "LastUsedTimeStop"))
                    except OSError:
                        continue
                    if began and not ended:
                        found.append(name.split("#")[-1])
        return found

    def devices(self) -> tuple[list[str], list[str]]:
        there = self.audio.Devices(self.back)
        found = {"in": there.get_captures(), "out": there.get_playbacks()}
        self.ids = {(way, d["name"]): d["id"] for way, ds in found.items() for d in ds}
        return [d["name"] for d in found["in"]], [d["name"] for d in found["out"]]

    def plays(self, name: str) -> bool:
        """Does another program play something in the headset?"""
        listed = self.tools.GetDeviceEnumerator().EnumAudioEndpoints(self.render, self.active)
        for device in (listed.Item(i) for i in range(listed.GetCount())):
            i = device.GetId()
            if i not in self.known:
                self.known[i] = self.tools.CreateDevice(device).FriendlyName or ""
            if name.lower() not in self.known[i].lower():
                continue
            sessions = self.tools.CreateDevice(device).AudioSessionManager.GetSessionEnumerator()
            for s in (sessions.GetSession(n) for n in range(sessions.GetCount())):
                if s.QueryInterface(self.control).GetProcessId() != os.getpid() and s.QueryInterface(self.meter).GetPeakValue() > LOUD:
                    return True
        return False

    def microphone(self, name: str, got):
        def take():
            while True:
                got((yield).tobytes())

        to = take()
        next(to)
        mic = self.audio.CaptureDevice(self.audio.SampleFormat.SIGNED16, 1, RATE, 80, self.ids["in", name], backends=self.back)
        try:
            mic.start(to)
        except Exception:
            mic.close()
            raise
        return mic

    def loudspeaker(self, name: str, rate: int, pull):
        def give():
            need = yield b""
            while True:
                need = yield pull(need)

        source = give()
        next(source)
        out = self.audio.PlaybackDevice(self.audio.SampleFormat.SIGNED16, 1, rate, 100, self.ids["out", name], backends=self.back)
        try:
            out.start(source)
        except Exception:
            out.close()
            raise
        return out


def main(system, names: list[str]) -> None:
    said, orders = queue.SimpleQueue(), queue.SimpleQueue()
    pipe_in, pipe_out = sys.stdin.buffer, sys.stdout.buffer

    def write() -> None:
        try:
            while True:
                kind, body = said.get()
                pipe_out.write(kind + struct.pack("<I", len(body)) + body)
                pipe_out.flush()
        except OSError:
            os._exit(1)

    def read() -> None:
        while len(head := pipe_in.read(5)) == 5:
            size = struct.unpack("<I", head[1:])[0]
            orders.put((head[:1], pipe_in.read(size) if size else b""))
        orders.put(None)
        time.sleep(2)  # should closing a device hang: WSL is gone, so the microphone must be too
        os._exit(1)

    def watch() -> None:
        """In looks, not by the clock: a PC that slept has not hung."""
        seen, same = -1, 0
        while same < HUNG_S:
            time.sleep(1)
            seen, same = room.ticks, same + 1 if room.ticks == seen else 0
        os._exit(4)

    room = Room(system, names, lambda kind, body: said.put((kind, body)))
    for job in (read, write, watch):
        threading.Thread(target=job, daemon=True).start()
    next_tick = 0.0
    try:
        while True:
            try:
                order = orders.get(timeout=STEP_S)
                if order is None:
                    break
                room.take(*order)
            except queue.Empty:
                pass
            if time.monotonic() >= next_tick:  # also while many samples come in
                next_tick = time.monotonic() + STEP_S
                room.tick()
    finally:
        room.close()
    os._exit(0)


if __name__ == "__main__":
    sys.dont_write_bytecode = True
    sys.path.insert(0, sys.argv[1])
    main(Windows(), sys.argv[2:])
