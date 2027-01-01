<h1 align="center">Talk It Done</h1>
<p align="center"><b>Talk to the Claude Code sessions on your PC from anywhere in the house, and hear them answer.</b></p>
<p align="center"><img src="docs/pictures/hero.gif" width="760" alt="The page of the Echo Show: Just Rachel with a highland cow and her calf in a pasture, and the numbers of the day over it. Somebody asks: Computer, what is left on the website? Rachel listens, the request runs along a line to the session, and she speaks the answer: two things, the contact page, and a last look at the menu on a phone."></p>
<p align="center"><b>Runs on Linux or WSL 2. A PC with a microphone is enough. Best with an older Echo Show that you unlock yourself.</b></p>
<p align="center"><sub>This is the demo, with made-up sessions. <code>scripts/demo</code> plays it in your own browser: it needs Node and nothing else.</sub></p>

You start a task at the desk and walk away. From the kitchen you ask how it is going, hand out the next task, and hear when it is done. What cannot be undone waits for your yes.

**What it does, in a minute and a half.** You ask from the kitchen, it answers, it waits for your yes before it deletes, and in your browser you type to a session or hold a button and talk. The sessions and answers are made up, and the voices are computer-made.

https://github.com/user-attachments/assets/daeb184d-6bf1-4013-be1c-347cb1346132

Want an assistant that works your Windows PC for you? That is a project of its own: [Talk It Done Desktop](https://github.com/jimmyjames177414/talk-it-done-desktop).

[What it does](#what-it-does) · [How it works](#how-it-works) · [Set it up](#set-it-up) · [Which Echo Show](#which-echo-show-can-you-use) · [What you can say](#what-you-can-say) · [Make it yours](#make-it-yours) · [Safety](#safety) · [Limits](#limits) · [About the author](#about-the-author)

## What it does

Everything in these pictures is made up. They are from the demo, except the five of Just Rachel's films further down.

**It asks before it does what cannot be undone.** Deleting, publishing and writing to a person wait for "Computer, yes", or for a finger that rests on Yes for a second.

<img src="docs/pictures/yes.gif" width="640" alt="Line Rachel hears: delete the old drafts. She asks: shall I delete the 14 old drafts? They cannot be brought back. A finger holds Yes, and she says that it is done.">

**You see what became of every request.** Two at once are fine, and what was understood too late is not sent until you say so.

| | |
|---|---|
| <img src="docs/pictures/two-at-once.png" width="400" alt="Request 2 is being answered while request 1 is still worked on"> | <img src="docs/pictures/heard-too-late.png" width="400" alt="I heard this too late, so I did not send it. A button: Send it"> |

**No Echo? Hold a button and speak.** The page in your browser hears you, and reads the answer out. Your sound stays on your PC.

<img src="docs/pictures/talk-page.png" width="640" alt="The home page in a browser. Above it the buttons What did I miss? and Calls. Below it the button Hold to talk, and the answer: Website, two things are left, the contact page, and a last look at the menu on a phone.">

**A session stops with a question, and you answer from where you are.** Click a choice on the page. With an Echo you can say "the second one", in the mode "Acts without a yes". It stands in the terminal too, and the first answer counts. When it asks for a permission or shows a plan, you answer at the PC.

<img src="docs/pictures/question.png" width="560" alt="One session in full, and below it its question with three choices, a field for an answer in your own words, and the button Hold to talk">

**Your sessions, those that need you first.** A tap shows one in full: talk to it, have its last answer read out, stop it, or reopen a closed one.

| | |
|---|---|
| <img src="docs/pictures/sessions.png" width="400" alt="Four sessions: one needs you at the PC, one works, one is idle, one has a job in the background"> | <img src="docs/pictures/session.png" width="400" alt="One session in full: what it said, and the buttons Talk to it, Read it out, More"> |

**Or count the cows.** With Just Rachel every session at work is a highland cow at the fence. One with a bell waits for you. From eight on they pile up.

<img src="docs/pictures/herd.gif" width="640" alt="Just Rachel, a highland cow and her calf in a pasture. At the fence stand three cows for three sessions. More and more come in, until twelve stand in a pile and a small sign says: and 2 more">

**How many agents they have out.** Titles that could give something private away are not shown.

<img src="docs/pictures/agents.gif" width="560" alt="Two sessions as lines that split into four strands, one for each agent">

**Your day in numbers.** You give the numbers you want in one small file. What you do not give is not there, and the page closes the gap.

| With numbers | Without |
|---|---|
| <img src="docs/pictures/home.png" width="400" alt="The time, the next meeting, tasks, pull requests, Claude use, hours left and the day of the sprint, over Rachel and her cows in the evening"> | <img src="docs/pictures/home-without-numbers.png" width="400" alt="The same page at night without a file of numbers: the time, the day under it, and on the board how many sessions are at work"> |

**Somebody to look at.** Two assistants come with it, each with a voice of her own. You pick one under the cog.

| Just Rachel | Line Rachel |
|---|---|
| <img src="docs/pictures/settings.png" width="400" alt="The settings: the assistant, Just Rachel, Play everything, and the colour of the cows: ginger, black, cream, or a new one every day"> | <img src="docs/pictures/home-line.png" width="400" alt="The same home page, drawn with one white line"> |

**And a little life, while nobody asks for anything.** Line Rachel is one line that draws everything. She has fifteen small stories, some with the whole family. A video of a minute shows who she is: [Meet Rachel](docs/video/meet-rachel.mp4).

| | |
|---|---|
| <img src="docs/pictures/kite.gif" width="400" alt="A girl runs in with a kite, it pulls her off her feet, and Line Rachel laughs"> | <img src="docs/pictures/campfire.gif" width="400" alt="The family and a beagle around a campfire. The smoke draws the Big Dipper"> |

Just Rachel's home is a film, by day, in the evening and at night, and she plays short ones: a cheer when a task is done, a coffee on the porch, a ride on a cow. **The films are not in this repo**, only three small ones for the
demo. They come as one separate download, and nothing needs them. Without them she stands in a [plain yard](docs/films.md), without the cows.

| | |
|---|---|
| <img src="docs/pictures/king.gif" width="400" alt="Just Rachel jumps and cheers: KING!"> | <img src="docs/pictures/coffee.jpg" width="400" alt="Coffee for two on the porch"> |
| <img src="docs/pictures/street.gif" width="400" alt="Just Rachel rides a highland cow down the street of a little western town, with a bird on its horn, and waves. The baker and the postman wave back"> | <img src="docs/pictures/call.gif" width="400" alt="Two highland cows come running to Just Rachel. The big one is there first. The calf runs so hard that it falls over, gets up with a flower on its nose, and all three laugh"> |
| <img src="docs/pictures/flick.gif" width="400" alt="Just Rachel throws her long hair back like in a shampoo advert. The highland cow beside her watches, does the same, and does it better"> | |

It also has a clock, and plays videos that you put on it: [docs/screen.md](docs/screen.md).

## How it works

```mermaid
flowchart LR
  you(("You")) -- "1. speak" --> show["Echo Show,<br/>phone or headset"]
  show -- "2. sound" --> ha["Home Assistant<br/>speech to text,<br/>text to speech"]
  ha -- "3. signed message<br/>over Mosquitto" --> svc["Talk It Done<br/>on your PC"]
  svc -- "4. your words" --> cc["Claude Code session<br/>with its guard"]
  cc -. "5. answer" .-> svc
  svc -. "6. what to say" .-> ha
  ha -. "7. voice" .-> show
  svc -. "the page" .-> show
```

Without an Echo it is shorter: the page in your browser takes the place of the first two boxes, and hands your sound to the same two speech programs on your PC ([docs/browser.md](docs/browser.md#talk-to-your-sessions)).

Your PC opens every connection. No port on it is opened to the network, and nothing here can be reached from the internet. Home Assistant and Mosquitto can run on the same PC;
one script puts both there.

## Set it up

You can stop after any step and have something that works: the demo after step 1, your own sessions in a browser after step 2, and typing to them there, talking to them in the browser after `scripts/speech`, and through an Echo after step 6. The programs are free.
You need a Claude plan or an API key that Claude Code runs on, and what you say counts there like what you type.

**What you need first.** For steps 1 and 2 the system, git, Node and Claude Code are enough.

- **Linux with systemd, or Windows with WSL 2.** No Mac. In WSL, `/etc/wsl.conf` needs the two lines `[boot]` and `systemd=true`; then `wsl --shutdown` in Windows, and open it again
- A few programs. Debian, Ubuntu: `sudo apt update && sudo apt install git python3 tmux curl build-essential`
- [Node](https://nodejs.org) 22 or newer, and [uv](https://docs.astral.sh/uv/getting-started/installation/), which gets the Python programs
- [Claude Code](https://code.claude.com/docs/en/setup) **2.1.295 or later**, signed in, and started once. `claude --version` says which one you have, `claude update` gets the newest. An older one
  would let a command through when the guard fails, so `scripts/install` refuses it
- Room on the disk: about 1.5 GB for Home Assistant and 1.5 GB for speech. The natural voices take about 8.5 GB more and an NVIDIA card with about 5 GB free; the other voices need no card
- **To unlock an Echo Show:** a PC started in Linux itself, for example from a USB stick, with about 7 GB free. It cannot be done from WSL or a virtual machine. After that WSL is fine

**1. Get it, and look at it.**

```bash
git clone https://github.com/jimmyjames177414/talk-it-done ~/talk-it-done
cd ~/talk-it-done
scripts/demo                     # http://127.0.0.1:4545 in your browser, Ctrl-C ends it
```

Keep the folder where it is: the service and the hook run from there. Every script says with `--help` what it does.

**2. Put it on this PC.** `--dry-run` says what it would do and changes nothing.

```bash
scripts/install --dry-run
scripts/install
```

It makes a secret and a broker password, puts its two hooks into `~/.claude/settings.json` after a backup, and installs a service of your own user. No sudo.

**Now see your own sessions, live.** Start `claude` in a second terminal, if none is open, and then:

```bash
scripts/screen                   # prints an address: open it in a browser on this PC, within 15 minutes
```

It is the page of the demo with your sessions on it: what each does, what you asked it last and what it said. No Home Assistant and no Echo. **Click a session and type to it** below the page: the
answer stands there. It begins in the mode **Conversation only**, so a session may read and answer, and change nothing until you type in its own terminal again. `scripts/screen --mode` picks another one, `scripts/screen --typing off`
ends the typing. Above the page you switch on that [it calls you](docs/browser.md#it-calls-you) when a session needs you or is done. A session that was open before the install takes nothing until you typed in its terminal once. Only this PC can open the page, and that address works once: [docs/browser.md](docs/browser.md).

**Talk to them there.** This needs a microphone and nothing else, no Home Assistant and no graphics card:

```bash
scripts/speech                   # speech to text and a voice, about 1.5 GB, up to 20 minutes
```

Hold the button **Hold to talk** below the page, say "What sessions are running?", and let go: [docs/browser.md](docs/browser.md#talk-to-your-sessions). That may be all you want. The next steps are for an Echo, a phone or a headset.

**3. Home Assistant.** You have none:

```bash
scripts/home-assistant           # 5 to 15 minutes, most of them silent
```

This gets Home Assistant and Mosquitto, runs both for this PC only, and connects everything. You have one already: follow [docs/home-assistant-setup.md](docs/home-assistant-setup.md),
about 40 minutes by hand, and end with `scripts/install --broker mqtt://<its address>:1883`.

**4. Try Home Assistant by typing.** No device needed yet. Start `claude` in a second terminal, then open http://127.0.0.1:8123. The user is `home`, and `scripts/doctor --copy-ha-password` puts
the password on the clipboard. On the dashboard **Talk It Done** switch **Voice** on, tap the speech bubble at the top right, and type "What sessions are running?"

<img src="docs/pictures/typing.png" width="560" alt="The window Assist of Home Assistant. Typed: What sessions are running? The answer: One session. Website is idle. Typed: What is the secret word in notes.txt? The session reads the file and answers.">

What you type goes the same way as what you say later, through the same guard. More: [docs/try-it.md](docs/try-it.md).

It begins in the mode **Conversation only**: a session may read and answer, and change nothing. Choose another one on the dashboard when you trust it: [Safety](#safety).

**5. Speech, for an Echo Show or a headset.** Both programs run on this PC. When you ran this in step 2 already, run it again now: it tells Home Assistant about them.

```bash
scripts/speech                   # about 1.5 GB, up to 20 minutes the first time
```

**6. What you talk to**

| You have | Then |
|---|---|
| an Echo Show | [docs/show.md](docs/show.md): unlock it (in Linux itself, not in WSL), set it to Wyoming, pick the wake word, then `scripts/show --address <its address>`. **Only with the Home Assistant from step 3**: with one of your own there is no script for it yet |
| a phone | needs a Home Assistant that the phone can reach, so not the one from step 3: [docs/home-assistant-setup.md](docs/home-assistant-setup.md), step 8. Not tried by us on a phone |
| an Echo with Alexa | [docs/home-assistant-setup.md](docs/home-assistant-setup.md#on-this-pc). What you say then passes through Amazon |
| a headset, in WSL | [docs/headset.md](docs/headset.md). Also only with the Home Assistant from step 3. Tested with made speech only |

**7. Look whether all of it is there**

```bash
scripts/doctor                   # each link of the chain, and under what fails how to fix it
```

Then ask: "Computer, what sessions are running?" A freshly unlocked Show listens for "Alexa" until you [give it another word](docs/show.md#the-wake-word).

**What can go wrong**

- *A session is not on the list.* Only sessions started on this PC count, in WSL those started inside WSL: not Claude Code in Windows itself, in the cloud or on another computer.
- *A session gives its status and takes no request.* It was open before step 2, or runs an older Claude Code. Restart it.
- *It asks at the PC first.* Sessions started with permissions switched off (bypass mode) do that before they take words from outside: [docs/settings.md](docs/settings.md#messages-from-other-sessions).
- *Nothing answers after a while.* The PC has to stay awake. Switch its sleep off, in Windows too.
- *Nothing after a restart of the PC.* In WSL the services begin when WSL does: open a terminal. In Linux itself they begin when you log in and end when you log out; `sudo loginctl enable-linger $USER` starts them with the PC.
- *Nothing after an update of Node.* The service and the hook name the old one: run `scripts/install` again.
- *A download stopped.* Run the same command again.
- *A port is taken.* Set `TALK_IT_DONE_HA_PORT` (8123) or `TALK_IT_DONE_BROKER_PORT` (1883) before step 3, and keep it set.
- Everything else: `scripts/doctor`, then [TROUBLESHOOTING.md](TROUBLESHOOTING.md). What it reads on your PC, and what you see without each part: [docs/what-it-needs.md](docs/what-it-needs.md).

**Update:** `git pull`, then `scripts/install` again. It keeps your secret and settings.
**Take it out:** [docs/uninstall.md](docs/uninstall.md).

## Which Echo Show can you use

> **Unlocking an Echo Show can break it for good.** Use one you can live without, and read [docs/which-show.md](docs/which-show.md) to the end before you buy or connect one.

It needs a Show that runs other software in place of Alexa. Four older models can be unlocked. **We have run Talk It Done on one device: an Echo Show 5, 2nd generation.**

| Model | Number on the bottom | With Talk It Done |
|---|---|---|
| **Echo Show 5, 2nd generation** (2021) | C76N8S | **Works**: one device, ours |
| Echo Show 5, 1st generation (2019) | H23K37 | Should work, not tried |
| Echo Show 8, 2nd generation (2021) | A8H3N2 | Should work, not tried. Our pages are drawn for the smaller screen |
| Echo Show 8, 1st generation (2019) | C7H6N3 | Only if it has not updated since about 2 November 2026. Not tried |
| Every other one, also all newer ones | | No, as of 31 December 2026 |

Keep a Show off Wi-Fi until it is unlocked: Amazon closes these ways in with updates. How to tell the models apart, what can go wrong, and the source of each line: [docs/which-show.md](docs/which-show.md).

**No Show?** [Hold a button in the browser](docs/browser.md#talk-to-your-sessions) and speak. A phone with the Home Assistant app, an Echo that still runs Alexa, a Bluetooth headset (WSL only), or typing will do too.

## What you can say

| Say | What happens |
|---|---|
| "What sessions are running?", "What sessions are you running?" | Names and states |
| "Switch to website" | That session hears you from now on, until you have not spoken to it for half an hour |
| "What are you working on?" | What it is doing, and the last thing you asked it |
| "What did I miss?", "Did I miss anything?", "Catch me up" | Who needs you, what failed, what is done and what still works, in about half a minute, since you last asked. It costs no use of Claude |
| "Investigate the failing tests" (any sentence) | Goes to the chosen session, word for word |
| "Tell menu to list the open bugs" | Goes to that session, which is then the chosen one |
| "Read your last response" | All of it. The wake word, or a tap on the words, ends it |
| "Stop the current task" | One Escape, for sessions inside tmux |
| "Resume the garden session" | Reopens a closed one in tmux, in normal permission mode |
| "Never mind", also at the end of a sentence | Takes the request back |
| "Computer, the second one", "Postgres", or "my answer is ..." | Answers a session's question with choices, with an Echo, a phone or a headset. On the page in the browser you click the choice. Only in "Acts without a yes", and not when its words speak of deleting, publishing, sending, paying or rights |
| "Computer, yes" or "Computer, no" | Answers the question before something is deleted, published or sent to a person |
| "Play the latest video", "pause", "rewind" | On the Show |

A video that talks on while the Show listens? Tap the Show: in WSL that pauses what plays on the PC, else it ends the listening, with what you said so far.

Session names are those you gave with `/rename`. When a name fits two sessions, or none, it asks and sends nothing. More in [docs/settings.md](docs/settings.md) and
[docs/screen.md](docs/screen.md).

## Make it yours

Rachel and the family are ours, shown as an example. Put in your own.

| What | How |
|---|---|
| Wake word | `scripts/settings --wake-word alexa`, and the same word [on the Show](docs/show.md#the-wake-word) |
| Voice | `scripts/speech --voices` lists them, `scripts/speech --voice kokoro-bf_emma` takes one. A recording of your own, or of somebody who said yes, works too |
| Hours, names for sessions, little scenes | `scripts/settings` shows them all: [docs/settings.md](docs/settings.md) |
| The numbers on the home page | one file, `my-day.json`: [docs/my-day.md](docs/my-day.md) |
| The figure | eight small pictures: [docs/make-it-yours.md](docs/make-it-yours.md#your-own-figure) |
| Another assistant beside the two | one entry, one page, one voice: [docs/make-it-yours.md](docs/make-it-yours.md#one-more-assistant) |
| Films for what happens, and for the home | any film with the right name: [docs/films.md](docs/films.md) |
| The colour of the cows | the cog on the Show |
| A new page to swipe to | [docs/make-it-yours.md](docs/make-it-yours.md#a-new-page) |

`scripts/demo` shows each change at once, without a Show.

## Safety

| Mode, chosen in Home Assistant, or without it with `scripts/screen --mode` | Reading files | Everything else |
|---|---|---|
| Conversation only (the default) | allowed | refused |
| Supervised | allowed | asks at the PC, and the Echo says that it waits for you |
| Acts without a yes | allowed | allowed as if you had typed it, except for the three below |

- **Deleting, publishing and writing to a person wait for a yes, in every mode that may act.** It counts once, for that one kind of action, for five minutes. The guard knows the
  usual commands for the three, not every one, and it takes overwriting a file for ordinary work. There only Claude's own question stands before it: [docs/safety.md](docs/safety.md#what-waits-for-a-yes).
- **A yes does not prove who spoke.** In "Acts without a yes" whatever is heard can run commands, also a guest or the television.
- **The Voice switch** in Home Assistant turns everything off, also in the middle of a task.
- **What you type or say on the page in the browser** goes by the same rules, through the same guard. A yes to deleting, publishing or writing to a person is a click on the button there, and a typed or spoken one does not count.
  `scripts/screen --typing off` ends it, also in the middle of a task.
- **A notification of that page** has the name of a session and a few of its words on your screen, and Windows or your desktop may keep it in a list. A tick hides both.
- **A question with choices** can be answered on the page in every mode, and through an Echo or on a Show only in "Acts without a yes". An answer is no yes to the three above: [docs/safety.md](docs/safety.md#questions-with-choices).
- **What goes out:** your requests and the files a session reads go to Anthropic, as with everything you type into Claude Code. Your voice stays on this PC with an Echo Show, a headset or the page in the browser.
  Talk It Done sends nothing to its author and has no statistics.

The whole of it, and what it does not protect: [docs/safety.md](docs/safety.md).

## Limits

- **The way into a session is not documented by Anthropic and may change with any update of Claude Code.** Then requests stop arriving, and it says so. The guard is a documented
  hook and does not depend on it.
- **English only**, both what it understands and what it says.
- One PC, one Echo Show or one page in a browser. There is no wake word in the browser: you hold a button. No Mac. The PC has to be awake.
- **How well it is tested.** It grew at home, on one Echo Show 5 and one PC with WSL 2. This public copy was made from that. Its tests, its installer, its Home Assistant, typing in it, talking in the browser with a made voice for a microphone, and real, short
  Claude Code sessions were run with it; its scripts for speech, the Show and the headset, the tap that pauses a video and the home with the cows only in a browser and against stand-ins. If a step fails for you, please open an issue.
- A session outside tmux cannot be stopped by voice, and a closed one cannot be reopened.

## More

- [What we learned](docs/lessons.md): thirteen lessons, with the numbers. A quiet voice near a fan is harder than any test set, and people pause for three seconds in the middle of a thought
- [The Show](docs/show.md) and [its screen](docs/screen.md), [a headset at the PC](docs/headset.md), [settings](docs/settings.md), [troubleshooting](TROUBLESHOOTING.md)
- Tests: `cd service && npm ci && npm test`. They use a pretend Claude, a pretend Show and a pretend home folder. **For the full run you need Google Chrome or Chromium, and ffmpeg**
  (`sudo apt install ffmpeg`); without them the tests of the pages and the films are skipped. `test/live/` starts real, short Claude Code sessions of its own and uses your plan

## Licence and credits

The code is free under the [MIT licence](LICENSE). **The drawings, films and stories of the family are not under it:** all rights reserved, shown as an example; swap in your own. Which files that is, and how they were made:
[LICENSE-DRAWINGS.md](LICENSE-DRAWINGS.md).

It stands on other people's work, above all [Home Assistant](https://github.com/home-assistant/core), [Mosquitto](https://github.com/eclipse-mosquitto/mosquitto),
[echo-dot-assist](https://github.com/Gamer92000/echo-dot-assist), [Kiosk Satellite](https://github.com/jxlarrea/kiosk-satellite), Parakeet, Piper and Qwen3-TTS. All of it, with licences:
[docs/credits.md](docs/credits.md). Where each voice comes from: [VOICES.md](service/speech/VOICES.md).

Talk It Done is not made, checked or supported by Anthropic, Amazon or Home Assistant.

## About the author

I'm Jim Miller. I build things that take work off my hands. I wanted to talk to my coding sessions while I walk about the house, so I designed and built Talk It Done
together with Claude Code. Two things matter to me in it: that it is safe, and that it is a pleasure to look at.

## Dedication

*For my family, and for Rachel first.*
*The face on this screen is drawn after hers, because a house is a better place when she is in it.*
*Thank you, all of you, for sharing yours with a screen that talks.*
