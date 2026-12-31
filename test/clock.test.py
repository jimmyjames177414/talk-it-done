"""The hours voice is on, with Home Assistant's own helpers but a pretend clock. Run by test/clock.test.mjs."""
import asyncio
from datetime import datetime
import pathlib
import sys
from unittest.mock import AsyncMock, MagicMock, patch
from zoneinfo import ZoneInfo

sys.path.insert(0, str(pathlib.Path(__file__).parent.parent / "ha"))
from custom_components.talk_it_done import desk as module  # noqa: E402

ZONE = ZoneInfo("America/Denver")


class Disk:
    """What survives a restart."""

    kept: dict = {}

    def __init__(self, *_a, **_k) -> None: ...
    async def async_load(self): return Disk.kept
    async def async_save(self, data): Disk.kept = data


class Clock:
    """A desk, and the time it thinks it is."""

    def __init__(self) -> None:
        self.at = "2026-12-29 12:00"
        self.timers: list[float] = []

    def now(self) -> datetime: return datetime.strptime(self.at, "%Y-%m-%d %H:%M").replace(tzinfo=ZONE)

    def start(self):
        """Home Assistant starts."""
        self.desk = module.Desk(MagicMock(), "0" * 64)
        self.desk.async_control = AsyncMock()
        return self.desk

    async def look(self, at: str) -> bool:
        """20 seconds later, or tomorrow."""
        self.at = at
        await self.desk._beat(None)
        return self.desk.enabled


async def main() -> None:
    c = Clock()
    later = lambda _hass, seconds, _call: c.timers.append(seconds) or (lambda: None)  # noqa: E731
    with patch.object(module, "Store", Disk), patch.object(module.dt_util, "now", c.now), patch.object(module.time, "time", lambda: c.now().timestamp()), patch.object(module, "async_call_later", later):
        d = c.start()
        assert not d.enabled
        assert await c.look("2026-12-29 12:00") and d.until == "23:00" and not c.timers, "on after a start within its hours, without a timer"
        assert await c.look("2026-12-29 22:59")
        assert not await c.look("2026-12-29 23:00"), "off when they end"
        await d.async_by_hand(True)
        assert c.timers == [240 * 60] and d.until == "03:00" and await c.look("2026-12-29 23:30"), "by hand at night: the timer"
        await d.async_voice(False)
        assert not await c.look("2026-12-30 06:59") and await c.look("2026-12-30 07:00")

        await d.async_by_hand(False)
        assert not await c.look("2026-12-30 12:00"), "off by hand stays off"
        d = c.start()
        assert not await c.look("2026-12-30 12:05") and not await c.look("2026-12-30 22:00"), "after a restart too"
        d = c.start()
        assert await c.look("2026-12-31 08:00"), "but not the next day, though nothing ran at 07:00"

        await d.async_by_hand(False)
        d.settings["clock"] = False
        assert not await c.look("2026-12-31 08:00")
        d.settings["clock"] = True
        assert not await c.look("2026-12-31 08:00"), "off by hand also stays off when the clock is switched off and on"
        assert not await c.look("2026-12-31 22:00") and await c.look("2027-01-01 08:00"), "asleep from before 23:00 until after 07:00: a new day all the same"
        c.timers.clear()
        d.settings["clock"] = False
        assert await c.look("2026-12-31 08:01") and c.timers == [240 * 60], "without the clock it has the timer again"
        d = c.start()
        d.settings["clock"] = False
        assert not await c.look("2026-12-31 12:00"), "and a restart leaves it off"
        d = c.start()
        d.settings.update(voiceFrom="20:00", voiceTo="02:00")
        assert await c.look("2027-01-01 00:30") and not await c.look("2027-01-01 02:00") and not await c.look("2027-01-01 12:00") and await c.look("2027-01-01 20:00"), "over midnight"
    print("ok")


asyncio.run(main())
