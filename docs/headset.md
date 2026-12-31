# A Bluetooth headset at the PC

A second microphone beside the Show, or in place of it: "Computer, what sessions are running?" into a headset that is connected to this PC. The answer comes in the headset. The
gate is the same one: a yes counts only in the headset that was asked. **WSL only**, because Windows holds the microphone. **Tested with made speech and a pretend headset only.**

It is off until you run `scripts/headset --name "<a part of the name Windows shows for it>"`, after `scripts/speech`. It needs Python 3.14 in Windows and 1000 MB free on drive C:,
installs nothing there, and restarts the Home Assistant on this PC. If it breaks off, run it again. Take it out: `scripts/headset --remove`.

| You hear | It means |
|---|---|
| Two rising tones | The microphone is open |
| One high tone | It heard the word: speak on |
| Two falling tones | The request was not sent |

| When | Then |
|---|---|
| Any program uses a microphone, such as a call | The headset's microphone closes, and no answer is spoken into the call: it waits |
| Music plays in the headset | The microphone closes, so that the music keeps its good sound. "Computer" does not work then. Answers are still heard |
| The headset is off or out of reach | The answer waits up to 30 minutes, and is never spoken on the Show |
| Voice is off | The microphone is closed and nothing is recognized |
| Both the headset and the Show hear you | One of them takes it, and it is sent once |
| A video or another voice keeps the listening going | A voice more than 25 dB fainter than yours does not. For a louder one, [tap the Show](screen.md#a-tap-while-it-listens): that pauses what plays on this PC, or ends the listening |

## Good to know

- The microphones and loudspeakers of the PC itself are never used, only the headsets you name.
- What it hears stays in memory, three seconds of it, and is written nowhere. The one exception is `scripts/heard on`, which keeps the sound of requests for a day to find out where
  words get lost.
- Any program of yours on this PC could connect to port 16701 and get the sound after a wake word. It is open to this PC only.
- `scripts/doctor` says whether it listens, and if not, why. The log, events only: `journalctl --user -u talk-it-done-headset -n 30`.

## How it works

`service/headset/headset.py` is a satellite for Home Assistant (Wyoming protocol, 127.0.0.1:16701). It starts `windows.py` with the Python of Windows. A small model (sherpa-onnx)
hears the wake word, speech to text reads that second and a half once more, and only then does Home Assistant get any sound. Every 20 seconds Talk It Done in Home
Assistant says whether Voice is on; without that for 70 seconds the microphone closes.
