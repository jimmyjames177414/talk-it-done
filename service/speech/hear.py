"""Speech to text: `python -m wyoming_faster_whisper` without the "uh" and "um", with one line in the log for every request, and, only while the user has it switched on,
the sound of a request kept beside its text. scripts/heard switches that on and off, and deletes what is a day old.

    python hear.py <the options of wyoming_faster_whisper>
"""

import json
import logging
import os
import re
import shutil
import time
import wave
from pathlib import Path

from wyoming_faster_whisper.__main__ import run
from wyoming_faster_whisper.faster_whisper_handler import FasterWhisperTranscriber

try:
    from wyoming_faster_whisper.onnx_asr_handler import OnnxAsrTranscriber
except ImportError:  # not installed: the server takes Whisper then
    OnnxAsrTranscriber = None

LOG = logging.getLogger("hear")
# It writes down every request in the log, word for word. What somebody said has no place there
logging.getLogger("wyoming_faster_whisper.dispatch_handler").setLevel(logging.WARNING)
KEPT = Path(os.environ.get("TALK_IT_DONE_HEARD") or Path.home() / ".local/share/talk-it-done-heard")
DAY = 86400


def keeping(now: float) -> bool:
    """Until when is written in the folder. Nothing written, not a number, over, or more than a day away: off."""
    try:
        return 0 < float((KEPT / "until").read_text()) - now <= DAY
    except (OSError, ValueError):
        return False


def keep(wav: str, note: dict, now: float) -> None:
    name = KEPT / f"{time.strftime('%Y%m%d-%H%M%S', time.localtime(now))}-{int(now * 1000) % 1000:03d}"
    old = os.umask(0o077)
    try:
        shutil.copyfile(wav, f"{name}.wav")
        Path(f"{name}.json").write_text(json.dumps(note) + "\n")
    finally:
        os.umask(old)


def tidy(text: str) -> str:
    """Parakeet writes every "uh" down, and an answer is not better for it."""
    text = re.sub(r"(?<![\w-])(?:uh|um|uhm|er)(?![\w-])[,.]?\s*", "", text, flags=re.IGNORECASE).strip()
    return text[:1].upper() + text[1:]


def noted(real):
    """One transcriber's own method, with the line in the log and, while it is switched on, the recording."""

    def transcribe(self, wav_path, *args, **kwargs) -> str:
        began = time.time()
        heard = real(self, wav_path, *args, **kwargs)
        text = tidy(heard)
        try:
            with wave.open(str(wav_path)) as w:
                seconds = w.getnframes() / w.getframerate()
            note = {"at": round(began, 1), "seconds": round(seconds, 1), "words": len(text.split()), "took": round(time.time() - began, 1), "load": round(os.getloadavg()[0], 1), "by": type(self).__name__}
            kept = keeping(began)
            if kept:
                keep(str(wav_path), {**note, "text": text}, began)
            LOG.info("%s s of sound, %s words, written down in %s s, load %s%s", note["seconds"], note["words"], note["took"], note["load"], ", kept" if kept else "")
        except Exception:  # noqa: BLE001  the user's words come first, whatever goes wrong here
            LOG.exception("no note about this request")
        return text

    return transcribe


for each in filter(None, (FasterWhisperTranscriber, OnnxAsrTranscriber)):
    each.transcribe = noted(each.transcribe)

if __name__ == "__main__":
    try:
        run()
    except KeyboardInterrupt:
        pass
