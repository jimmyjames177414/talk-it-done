# The voices

The default is **`piper-ljspeech-high`**: it runs on any PC, and its recordings are in the public domain. Only voices that may be used by anybody, also for money, are on the list.

## In this folder

| Voice | Files | Where it comes from | Licence |
|---|---|---|---|
| `bright`, for Just Rachel | bright.flac, bright.txt | made up from a description in words with Qwen3-TTS. Nobody's voice | the model: Apache 2.0 |
| `line`, for Line Rachel | line.flac, line.txt | the same | the same |
| `nora` | nora.flac, nora.txt | the same | the same |
| `calm` | calm.flac, calm.txt | the same | the same |

## Downloaded by `scripts/speech`, not in this repo

| Voice | Where it comes from | Licence |
|---|---|---|
| `piper-ljspeech-high`, `-medium` | [LJ Speech](https://keithito.com/LJ-Speech-Dataset/), a reader of LibriVox | public domain |
| `piper-kristin-medium`, `piper-norman-medium` | LibriVox readers, by way of [Piper voices](https://huggingface.co/rhasspy/piper-voices) | public domain |
| `kokoro-*` | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | Apache 2.0 |
| `pocket-eve`, `pocket-michael` | [VCTK](https://datashare.ed.ac.uk/handle/10283/3443), by way of [Kyutai's voices](https://huggingface.co/kyutai/tts-voices) | CC BY 4.0: name the source when you publish sound made with them |
| `pocket-alba` | [Kyutai's voices](https://huggingface.co/kyutai/tts-voices), folder alba-mackenna | see there: **not checked by us** |
| the model behind `qwen*` | [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) | Apache 2.0 |

## Left out on purpose

| Voice | Why |
|---|---|
| a sample from [Expresso](https://speechbot.github.io/expresso/) (Meta) | CC BY-NC 4.0: only with the source named, and never for money. In a public repo everybody who copies it would have to keep to that, and the repo could not be under one free licence as a whole |
| Piper `lessac` | the Blizzard licence: research only |
| Piper `ryan`, `hfc_female` | CC BY-NC-SA 4.0 |
| Pocket `cosette`, `jean` | made from Expresso and EARS: not for money |

For use at home you can put such a one back yourself: `<name>.flac`, ten seconds of it, and `<name>.txt`, its words, make the voice `qwen0.6b-<name>`. Take only a voice whose
owner said yes.
