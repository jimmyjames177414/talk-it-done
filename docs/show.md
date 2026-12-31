# An Echo Show without Alexa

[echo-dot-assist](https://github.com/Gamer92000/echo-dot-assist) listens and speaks, [Kiosk Satellite](https://github.com/jxlarrea/kiosk-satellite) shows the page
([screen.md](screen.md)). This PC opens every connection to the Show.

**What you need for it:** a PC started in **Linux itself**, for example from a USB stick, with about 7 GB free. The unlock does not work from WSL or a virtual machine, because it needs the
USB port directly. After that you never need it again: steps 1 and 4 are done on the PC with your sessions, and there WSL is fine. On a stick, keep the folder of echo-dot-assist on a real
drive, because the stick forgets, and `secrets/update.key` in it is the key to the Show.

## 1. On the PC with your sessions: speech

`scripts/speech` puts two programs here, for this PC only: speech to text (Parakeet) and text to speech (Piper). Nothing you say leaves the PC. About 1.5 GB. It works with the
Home Assistant that `scripts/home-assistant` runs here. **The rest of this page needs that one too:** `scripts/show` stops with a Home Assistant of your own. Know that before you unlock a Show.

## 2. In Linux: unlock the Show and put echo-dot-assist on it

**A failed unlock ends that Show for good.** Read [which ones can be unlocked](which-show.md), then follow echo-dot-assist's own page for your model from beginning to end. We do not repeat
its steps, because a copy goes out of date. Its setup offers Kiosk Satellite, which shows our page: say yes. Later it is `scripts/kiosk-install.sh` in the folder of echo-dot-assist, with
the Show on USB, or `scripts/kiosk-install.sh <address of the Show>` over Wi-Fi.

## 3. Still there, with the Show on USB: switch it to Wyoming

A fresh Show talks to Home Assistant in another way (ESPHome). One line in one file on the Show changes that, as
[echo-dot-assist describes it](https://github.com/Gamer92000/echo-dot-assist/wiki/Advanced#hassmicconf):

```bash
adb pull /data/local/hassmic/hassmic.conf
sed -i 's/^PROTO=.*/PROTO=wyoming/' hassmic.conf
grep PROTO hassmic.conf                      # has to say PROTO=wyoming. No such line? Add it
adb push hassmic.conf /data/local/hassmic/hassmic.conf
adb shell chmod 644 /data/local/hassmic/hassmic.conf
adb reboot
```

## 4. Connect them

1. Give the Show a fixed address in your router.
2. `scripts/show --address <that address>`. The Show says "Talk It Done can speak here". Once Kiosk Satellite is on it, run the same command again: it sets a password,
   switches the app's microphone, camera and reports off, and starts the page. Switch the app's internet access off on echo-dot-assist's settings page.
3. Tell Talk It Done which word the Show listens for. A fresh one listens for **Alexa**: `scripts/settings --wake-word alexa`.
4. Switch Voice on in Home Assistant and ask: "Alexa, what sessions are running?"

A new address: the same command with the new one. Is it all there: `scripts/doctor`. Take it out: `scripts/show --remove`.

## The wake word

**The easy way: keep "Alexa".** It is the word a freshly unlocked Show comes with. `scripts/settings --wake-word alexa` puts it on the screen too, and that is all.

**"Computer", or another word that Amazon made:**

1. On the Show's settings page (`http://<its address>:28931`), Models, press **Download from Amazon** and follow it. It wants your Amazon account for this, and the Show then stands in your
   Alexa app until you sign it out on the same page.
2. In Wyoming mode Home Assistant has no choice of words, so tell the Show itself, over USB or, from the folder of echo-dot-assist, after `scripts/adb-wifi.sh <address of the Show>`:

   ```bash
   adb shell ls /data/local/hassmic/models                                          # the words that are there
   adb shell 'echo computer-en-US > /data/local/hassmic/state/wake_word'            # one of them, spelled the same
   adb reboot
   ```

3. Tell Talk It Done: `scripts/settings --wake-word computer`.

The file in step 2 is not in echo-dot-assist's wiki, only in its program (`src/hassmic/main.c`), so it may change. If the Show does not hear the new word, it still listens for "Alexa".

## What it does not protect

- In Wyoming mode the voice connection has no password and no encryption: somebody on your Wi-Fi could listen in, or speak as the Show. What a voice may do depends on the
  [mode](../README.md#safety).
- The app's password goes over the Wi-Fi without encryption too.

## A long answer

Everything Claude wrote in its last message is spoken, without code, tables, paths, links and secrets. It goes out in pieces of up to 220 characters, because the Show
does not listen for its wake word while the sound of a piece is still being made. The wake word ends it at once, a tap on the words at the end of the piece.
A session can write a line that begins with `Spoken:` for what is only for the ear.

## Its voice

`scripts/speech --voices` lists them, `scripts/speech --voice <name>` takes one, and puts the old one back when the new one does not work. Everything is made on this PC.

| Family | Starts after | Runs on |
|---|---|---|
| Piper | 0.3 to 1.3 s | processor |
| Kokoro | 1.3 s | processor |
| Pocket | 0.2 s | processor |
| Qwen | 0.4 s | NVIDIA card, about 4 GB of it, and 8.5 GB on the disk |

A Qwen voice is a short recording and its words. It stays on the card in the hours of `scripts/settings --hours` and gives the card up when another program works there; then,
and while it loads, the answer waits, and Piper speaks when it cannot come at all. A recording of your own, `<name>.flac` and `<name>.txt` in `service/speech/`, is the voice `qwen0.6b-<name>`.
**Use only a voice whose owner said yes.** Where the ones here come from: [VOICES.md](../service/speech/VOICES.md).
