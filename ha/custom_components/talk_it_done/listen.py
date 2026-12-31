"""When has somebody finished speaking? Home Assistant's own answer is 0.7 or at most 1.25 seconds of silence, and an "uh"
in between does not start that count again. Here every sound the speaker makes does, and the pause may be as long as you like.

The detector knows words, and misses many an "uh". So a sound also counts when it is about as loud as the words were and
stands out from the room, for longer than a click. A fan or running water does not stand out: it is there all the time.
"""

from array import array
from collections import deque
from asyncio import Event, timeout
from collections.abc import AsyncIterable, AsyncIterator, Awaitable, Callable
from math import log10

CHUNK = 320  # bytes: 10 ms at 16 kHz, 16 bits, one channel
TOTAL_S = 25  # the Echo itself gives up after 30 seconds, and the words still have to be written down
LONG_S = 45  # when it could be told to wait another 30, which has to happen before
ASK_S = 24
STALL_S = 5  # no more sound comes from the Echo
NOTHING_S = 8  # woken, and nobody speaks
BEGUN_S = 0.3  # of words in all: less is the end of the wake word, or a knock
WORD_S = 0.05  # in one piece
SOUND_S = 0.15  # in one piece: an "uh" is longer, a click or a drop is not
LONG_TALK_S = 3.5  # of words in all: the user is telling something, and no longer asking a short question
THINKS_S = 2  # so much longer may the user be silent then, before it counts as the end
BELOW_DB = 15  # quieter than the words by more than this: somebody else, or the room
ABOVE_DB = 8  # louder than the room by at least this
FAINT_DB = 25  # words fainter than the user's by more than this are somebody else's: a video on the other side of the room


def loudness(piece: bytes) -> float:
    """In decibels, of some 16-bit sound."""
    samples = array("h", piece)
    return 10 * log10(sum(x * x for x in samples) / len(samples) + 1)


class Ending:
    """Told about each 10 ms, says whether to go on listening."""

    def __init__(self, pause: float) -> None:
        """Pause: seconds of silence that end a short request. In a long one the user stops to think, and gets THINKS_S more."""
        self._pause = pause
        self.limit = TOTAL_S
        self.total = self._words = self._word = self._sound = self._quiet = 0.0
        self._level = 0.0  # how loud the words are
        self._recent: deque[float] = deque(maxlen=10)
        self._room: deque[float] = deque(maxlen=300)  # three seconds, each entry the mean of 0.1 s

    def goes_on(self, probability: float, level: float) -> bool:
        """Probability that these 10 ms hold a voice, below zero while the detector is still warming up. Level: see loudness."""
        self.total += 0.01
        self._recent.append(level)
        now = sum(self._recent) / len(self._recent)
        if now > 1:  # the Echo starts each request with 0.8 seconds of nothing at all, which is no room
            self._room.append(now)
        if probability > 0.5 and (self._words < BEGUN_S or level > self._level - FAINT_DB):
            self._words += 0.01
            self._word += 0.01
            self._level += (level - self._level) * (0.02 if self._words > 0.1 else 0.3)
        else:
            self._word = 0.0
        stands_out = bool(self._room) and level > max(self._level - BELOW_DB, min(self._room) + ABOVE_DB)
        self._sound = self._sound + 0.01 if stands_out else 0.0
        self._quiet = 0.0 if self._word >= WORD_S or self._sound >= SOUND_S else self._quiet + 0.01
        if self.total >= self.limit:
            return False
        if self._words < BEGUN_S:
            return self._quiet < NOTHING_S
        return self._quiet < self._pause + (THINKS_S if self._words >= LONG_TALK_S else 0)


async def until_finished(
    stream: AsyncIterable[bytes], pause: float, voice: Callable[[bytes], float], longer: Callable[[], Awaitable[bool]] | None = None, skip: float = 0, enough: Event | None = None
) -> AsyncIterator[bytes]:
    """The same sound, up to where its speaker has finished. longer: asks the Echo for more time, when the user is still speaking.
    skip: so many seconds of the beginning do not count, they are not the user's request yet. enough: once it is set, this is the end."""
    ending, rest, sounds, skip = Ending(pause), b"", aiter(stream), int(skip * 100)
    while True:
        try:
            async with timeout(STALL_S):
                sound = await anext(sounds)
        except (StopAsyncIteration, TimeoutError):
            return
        yield sound
        if enough and enough.is_set():
            return
        if longer and ending.total >= ASK_S:
            ending.limit, longer = LONG_S if await longer() else TOTAL_S, None
        rest += sound
        while len(rest) >= CHUNK:
            piece, rest = rest[:CHUNK], rest[CHUNK:]
            skip -= 1
            if skip < 0 and not ending.goes_on(voice(piece), loudness(piece)):
                return
