# Which Echo Show can you use?

Talk It Done needs an Echo Show that runs other software in place of Alexa: [echo-dot-assist](https://github.com/Gamer92000/echo-dot-assist) for the voice, and [Kiosk Satellite](https://github.com/jxlarrea/kiosk-satellite) for the screen. For that the Show must be unlocked first. Four older models can be. **We have run Talk It Done on one of them, the Echo Show 5, 2nd generation.** For the other three we rely on the projects linked here.

> **Opening an Echo Show can break it for good.** Use one you can live without. Read "Before you buy" and "What can go wrong" first.

## These can work

| Model | Year | Model number | Screen | Works with | How sure, and since when | Source |
|---|---|---|---|---|---|---|
| **Echo Show 5, 2nd generation** | 2021 | C76N8S | 5.5 inch, 960 x 480 | echo-dot-assist, Kiosk Satellite, TECHO5 | **Works with Talk It Done**: one device, ours, since 29 December 2026. echo-dot-assist has run on this model since 26 October 2026 | [echo-dot-assist](https://github.com/Gamer92000/echo-dot-assist/blob/main/devices/cronos/README.md) |
| **Echo Show 5, 1st generation** | 2019 | H23K37 | 5.5 inch, 960 x 480 | the same three | Should work, not tried with Talk It Done. echo-dot-assist has run on this model since 10 October 2026. TECHO5 says "in daily use" | [echo-dot-assist](https://github.com/Gamer92000/echo-dot-assist/blob/main/devices/checkers/README.md) |
| **Echo Show 8, 2nd generation** | 2021 | A8H3N2 | 8 inch, 1280 x 800 | the same three | Should work, not tried with Talk It Done. Our pages are drawn for the smaller screen. echo-dot-assist has run on this model since 14 October 2026, and several owners report it. It needs a different unlock | [echo-dot-assist](https://github.com/Gamer92000/echo-dot-assist/blob/main/devices/athena/README.md) |
| **Echo Show 8, 1st generation** | 2019 | C7H6N3 | 8 inch, 1280 x 800 | the same three | **Only if it has not updated since about 2 November 2026.** From build 8848 on, the usual unlock is closed. Not tried with Talk It Done | [echo-dot-assist](https://github.com/Gamer92000/echo-dot-assist/blob/main/devices/crown/README.md), [the report that it is closed](https://github.com/Gamer92000/echo-dot-assist/issues/182) |

[TECHO5](https://github.com/HuskerMinion/techo5#supported-devices) is another project for the same four models. It replaces the whole system. We have not used it on a real Show.

## These do not, today

| Model | Year | Model number | What is known |
|---|---|---|---|
| Echo Show 15, 2nd generation | 2024 | CP38RE | **Experiment only.** There is a way in for [one build, 7860](https://github.com/merzleckeier/echo-show-15-cypress-root) and for [another, 7809](https://github.com/starman2k01/echo-show-15-ghostlock), both from December 2026. Support in echo-dot-assist is [proposed, not accepted](https://github.com/Gamer92000/echo-dot-assist/pull/502), and a full spoken question and answer had not been tested |
| Echo Show 15, 1st generation | 2021 | H6Y2A5 | **Experiment only.** [A way in](https://github.com/BookCatKid/hoya-runtime-root) that is gone after each restart, tried on one device. Its author says that builds 7855 and 7860 close it |
| Echo Show 8, 3rd generation | 2023 | R85SD6 | Opened only [by soldering to the memory chip](https://hackaday.com/2026/07/08/hacking-amazon-echo-show-8-3rd-gen-via-uart-and-emmc/). Not supported by the projects above |
| Echo Show 5, 3rd generation | 2023 | H97N6S | No public way in found. [Someone is looking](https://github.com/bboe/firebreak/issues/342) |
| Echo Show 10, 3rd generation | 2021 | T4E4AT | No public way in found |
| Echo Show 8, 4th generation ("2025 release") | 2025 | MD6NE4 | No public way in found |
| Echo Show 11 | 2025 | E78T24 | No public way in found |
| Echo Show 21 | 2024 | SY7323 | No public way in found |
| Echo Show 16 | [December 2026](https://www.aboutamazon.com/news/devices/echo-show-16-smart-display) | we found none | Not yet on the project's list |
| Echo Show, 1st and 2nd generation | 2017, 2018 | MW46WB, DW84JL | No public way in found |

Source for this table where no other is linked: [echo-dot-assist's list of every Echo](https://github.com/Gamer92000/echo-dot-assist/blob/main/devices/MODELS.md). Look there again before you buy: this changes from week to week.

## How to tell which one you have

1. **Read the model number on the bottom.** It has six letters and digits, such as C76N8S. This is the one sure sign. Do not go by the look, the box or the title of a listing.
2. **On the two older Show 5s, look for a round headphone socket on the back.** The 1st generation has one, the 2nd does not ([iFixit](https://www.ifixit.com/Device/Amazon_Echo_Show_5)).
3. **Is it already set up?** Settings, Device Options, About shows the software version. Write down the number after the slash, for example 8892 in "NS65751/8892".

Do not connect a new or reset Show to Wi-Fi only to read its version. It can update itself.

## Before you buy

- **Ask the seller for a photo of the bottom.** If it is still set up, ask for the version too.
- **Keep it off Wi-Fi and out of the Alexa app until it is unlocked.** Amazon closes these ways in with updates, and Fire OS [cannot go back to an older version](https://github.com/jxlarrea/lineageos-echo-kiosk-satellite/blob/main/docs/unlocking.md).
- **A higher build number is not always worse.** What counts is the start-up code (the bootloader) that came with it. These are the builds as [firebreak read them](https://github.com/bboe/firebreak/blob/main/docs/devices.md) out of Amazon's files:

| Model | Builds with the older start-up code | Builds with the newer, closed one |
|---|---|---|
| Show 5, 2nd generation | up to 8151, and again 8851, 8890, 8892. [firebreak unlocked 18 of the 19 listed builds](https://github.com/bboe/firebreak/blob/main/docs/unlocking.md#echo-show-5-2nd-generation) on one Show | 8848 |
| Show 5, 1st generation | 6086 to 8151, and again 8851, 8890, 8892. By its start-up code this should unlock; we found no test of each build. One that has never updated since 2019 is [not covered by the USB unlock](https://github.com/jxlarrea/lineageos-echo-kiosk-satellite/blob/main/docs/unlocking.md) | 8848 |
| Show 8, 1st generation | up to 8151 | 8848 and every later one so far |
| Show 8, 2nd generation | has its own unlock and [its own list of versions](https://github.com/jxlarrea/lineageos-echo-kiosk-satellite/blob/main/docs/unlocking.md). One guide used 7809 | not known to us |

- **Read the unlock's own page first, all of it.** We do not repeat its steps, because a copy goes out of date:
  [Show 5, 2nd generation](https://xdaforums.com/t/unlock-root-twrp-unbrick-amazon-echo-show-5-2nd-gen-2021-cronos.4772596/),
  [Show 5, 1st generation](https://xdaforums.com/t/unlock-root-twrp-unbrick-amazon-echo-show-5-1st-gen-2019-checkers.4762900/),
  [Show 8, 2nd generation](https://xdaforums.com/t/unlock-root-twrp-unbrick-amazon-echo-show-8-2nd-gen-2021-athena.4804958/),
  [Show 8, 1st generation](https://xdaforums.com/t/unlock-root-twrp-unbrick-amazon-echo-show-8-1st-gen-2019-crown.4766687/).
  Use only the files for your exact model. The files for the others have the same names inside, and the wrong ones can leave the Show restarting without end.
- **You need a PC started in Linux itself**, with about 7 GB free, and a micro-USB cable that carries data. WSL and virtual machines [do not work for it](https://github.com/Gamer92000/echo-dot-assist#requirements), because the unlock needs the USB port directly. No Linux PC? One started from a USB stick (16 GB) will do. Once the Show is unlocked, WSL is fine for everything else. None of the four has to be opened or soldered for the usual unlock.

## What can go wrong

- **The Show can become useless, for good.** On the Show 5, 2nd generation, there is no known way back from a broken start-up code. Never pull the power or the cable while something is being written.
- **The warranty.** Amazon lists a [one-year warranty](https://digprjsurvey.amazon.com/csad/help/node/TinAkuz1r93YId3WWz) for these models. The Amazon warranty texts we could open [leave out "alteration"](https://digprjsurvey.amazon.com/csad/help/node/201854160). Expect no help from Amazon after an unlock.
- **Amazon can change its software at any time.** What unlocks today may not next week. Amazon promises security updates for all four models [until at least the end of 2029](https://digprjsurvey.amazon.com/csad/help/node/GMZQWNQRVENX4GTQ).
- **Alexa is gone afterwards.** echo-dot-assist can bring Amazon's apps back. We do not know whether Amazon accepts such a Show on an account again.
- **It is an old Android without Amazon's updates.** Keep it on a home network you trust. In the mode we use (Wyoming), the voice connection has no password and no encryption.
- **You depend on a few volunteers.** Kiosk Satellite may be used for [non-commercial purposes only](https://github.com/jxlarrea/kiosk-satellite/blob/main/LICENSE).

## Checked on 31 December 2026

We opened the pages linked here on that day, except the four unlock threads: the forum refuses automatic readers, so we know them only from search results and from what the projects quote. Read them yourself.

What we could not tell:

- Whether an updated Show 8, 1st generation, can still be unlocked by opening the case. Search results show one forum report that says so. We found no second one.
- When Amazon sent out build 8848. 2 November 2026 is the day a [public list of versions](https://ftvdb.com/echo/firmware/com.amazon.crown.android.os/) recorded it.
- Which versions of the Show 8, 2nd generation, its unlock accepts today.
- How well Talk It Done looks and hears on the three models we do not have.
- Where the number is printed on the large models for the wall (Show 15 and 21).
