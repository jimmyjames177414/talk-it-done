"""The headset at the PC, as Home Assistant sees it: a satellite of our own (service/headset/headset.py), which can be told and asked more than others."""

import asyncio
import re
from typing import Any

from homeassistant.components import assist_satellite
from homeassistant.core import HomeAssistant

FIRST = re.compile(r"\W*(?:(?:a|hey|okay|ok|uh|um)\W+)?(?:computers?|commuters?|compute)\b", re.IGNORECASE)  # the wake word, and what speech to text makes of it
WORD = re.compile(r"\bcomputers?\b", re.IGNORECASE)


def satellites(hass: HomeAssistant) -> list[assist_satellite.AssistSatelliteEntity]:
    """All there are. Without a program that brings one, Home Assistant does not even have a list."""
    component = hass.data.get(assist_satellite.DATA_COMPONENT)
    return list(component.entities) if component else []


def ours(entity: Any) -> bool:
    """Is this satellite the headset?"""
    satellite = getattr(getattr(getattr(entity, "service", None), "info", None), "satellite", None)
    return getattr(getattr(satellite, "attribution", None), "name", None) == "Talk It Done"


async def tell(entity: Any, voice: bool) -> dict[str, str]:
    """Tell it whether Voice is on: its microphone is only open then. It says "there" when somebody can hear an answer in it now,
    and of its last request: "word=2", two other words are in its sound before the wake word; "waits=1.5", the user had said nothing after
    it yet, and so many seconds of the sound are not the user's request; "woke=0.9", so many seconds ago it heard the word."""
    from wyoming.client import AsyncTcpClient  # noqa: PLC0415  only there with the Wyoming integration
    from wyoming.ping import Ping, Pong  # noqa: PLC0415

    if not (service := getattr(entity, "service", None)):  # its entry was taken out, or is being loaded anew
        return {}
    try:
        async with asyncio.timeout(2), AsyncTcpClient(service.host, service.port) as client:
            await client.write_event(Ping(text=f"voice {'on' if voice else 'off'}").event())
            if (event := await client.read_event()) and Pong.is_type(event.type):
                return dict(part.partition("=")[::2] for part in (Pong.from_event(event).text or "").split())
    except (OSError, TimeoutError, ValueError):
        pass
    return {}


def after_word(text: str, before: int, waits: bool) -> str:
    """What the user said to it: without the wake word, and without what somebody said just before, which was so many words. Speech to text
    sometimes leaves the wake word out: a "computer" somewhere else is the user's, and everything stays."""
    word = FIRST.match(text)
    if not word and before and (word := WORD.search(text)) and abs(len(text[: word.start()].split()) - before) > 1:
        word = None
    return text[word.end() :].lstrip(" ,.!?:;") or ("" if waits else "Computer.") if word else text
