"""hear.py with a pretend Whisper: what it keeps, when it keeps nothing, and that the user's words come through whatever goes wrong."""
import json, os, stat, sys, tempfile, time, types, wave
from pathlib import Path

root = Path(tempfile.mkdtemp()); kept = root / "kept"; os.environ["TALK_IT_DONE_HEARD"] = str(kept)
handler = types.ModuleType("h")
class T:
    def transcribe(self, wav, language, beam_size=5, initial_prompt=None): return "two words"
handler.FasterWhisperTranscriber = T
main = types.ModuleType("m"); main.run = lambda: None
other = types.ModuleType("o")
class O(T):
    def transcribe(self, wav, language, **_): return "Uh, tell um the nightly build, uh to wait. Um I am umpire, uh."
other.OnnxAsrTranscriber = O
sys.modules.update({"wyoming_faster_whisper.onnx_asr_handler": other, "wyoming_faster_whisper": types.ModuleType("w"), "wyoming_faster_whisper.__main__": main, "wyoming_faster_whisper.faster_whisper_handler": handler})
sys.path.insert(0, sys.argv[1]); import hear
hear.LOG.disabled = True
wav = root / "speech.wav"
with wave.open(str(wav), "wb") as w: w.setframerate(16000); w.setsampwidth(2); w.setnchannels(1); w.writeframes(b"\1\0" * 24000)
say = lambda p=wav: T().transcribe(p, "en", beam_size=5, initial_prompt="x")
def until(text): kept.mkdir(exist_ok=True); (kept / "until").write_text(text)
files = lambda: sorted(p.name for p in kept.iterdir() if p.name != "until") if kept.exists() else []

import logging; assert not logging.getLogger("wyoming_faster_whisper.dispatch_handler").isEnabledFor(logging.INFO)      # that line would hold what was said
assert O().transcribe(wav, "en") == "Tell the nightly build, to wait. I am umpire,"        # no uh and um
assert say() == "Two words" and not kept.exists()                                    # never switched on
for text in ("", "soon", "nan", str(time.time() - 1), str(time.time() + 90000), "inf"): until(text); assert say() == "Two words" and files() == [], text
until(str(time.time() + 60)); assert say() == "Two words"
sound, = [f for f in files() if f.endswith(".wav")]; note = json.loads((kept / sound.replace(".wav", ".json")).read_text())
assert note["text"] == "Two words" and note["seconds"] == 1.5 and note["words"] == 2 and (kept / sound).read_bytes() == wav.read_bytes()
assert all(stat.S_IMODE((kept / f).stat().st_mode) == 0o600 for f in files()) and len(files()) == 2
wav.write_bytes(b"no sound"); assert say() == "Two words" and len(files()) == 2      # nothing it can measure
print("ok")
