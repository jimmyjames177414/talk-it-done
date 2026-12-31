# Your sessions in a browser

The page of the Echo Show, on the PC where your sessions run. It needs no Echo, no Home Assistant and no broker. Tried with Google Chrome only.

```bash
scripts/install                  # once, step 2 of the README
scripts/screen                   # sets the page up and prints an address that works once
```

Open the address that it prints within 15 minutes, in WSL in a browser in Windows. The next time http://127.0.0.1:4546 is enough. It is there again after a restart of the PC: in WSL once WSL runs, in Linux itself once you log in.
For another browser, or when the address is used up or too old, run `scripts/screen` again. Another port: `scripts/screen --port 4600`.

Swipe with the mouse, and click where you would tap. The page keeps its shape and grows with the window.

## What is there without Home Assistant

| There | Not there |
|---|---|
| Home, with [your day in numbers](my-day.md) if you give them | A wake word. Here you [hold a button](#talk-to-your-sessions) while you speak |
| Sessions: each with its state, what you asked it last, and what it said last. In one of them a field to [type to it](#type-to-a-session) | The buttons that carry a session on, stop it or reopen it |
| Agents, Clock, and Videos that `scripts/play-on-show` put there | Videos that start by themselves. A new one waits until you click it |
| The cog, with both assistants. Just Rachel's home has three small films, those of the demo, until you have [her own](films.md) | Her short scenes, until you have them |

**With Home Assistant set up as well** the page is that of the Show, with all its buttons. The field and the button to talk below it come after `scripts/screen --typing on`. Voice has to be on for both, and the guard holds.

**One page at a time.** It is in the browser or on an Echo Show, not on both: `scripts/screen` takes it, `scripts/screen --remove` gives it back to the Show, and so does `scripts/show --address`.
In two tabs the newer one has it, and the other one says so.

## Type to a session

Click Sessions, then one of them. Below the page stands a field for it. Enter sends, Shift and Enter make a new line.

<img src="pictures/typing-page.png" width="640" alt="One session in full: its name, what it was asked last and what it said. Below it a field with a typed question, the button Send, and a line that says which mode holds and how to change it.">

- **What became of it** stands above the field: that it was sent, that the session works on it, or in plain words why it was not taken. The answer stands on the page as text, with its file names and paths.
- **A busy session** gets your request when it is free. Until then you can drop it. Only one waits: what you type after it stays in the field.
- **A session takes nothing** while its guard has not checked in, or while it waits for you in its terminal. The page says so.
- When the program starts anew, what stands in the field stays. A request that waited is not sent then: the page says so and gives you its words back.

What the session may do is the **mode**. Without Home Assistant you choose it in a terminal, and the page only shows it:

```bash
scripts/screen --mode conversation     # it may read and answer, and change nothing. So it begins without Home Assistant
scripts/screen --mode supervised       # for everything but reading it asks in its terminal
scripts/screen --mode act              # it does what you ask
scripts/screen --typing off            # no typing at all. --typing on brings it back
```

In the last mode the usual commands for three things still wait: **deleting, publishing and writing to a person**. That is [a net with holes](safety.md#what-waits-for-a-yes), not a wall. The question stands above the field with Yes
and No, for five minutes: first what your yes would allow, then all that the session asks, as it wrote it. Only a click counts, a typed "yes" does not.

**The mode holds longer than your request.** In the first two modes a session stays that way until you type something in its own terminal, also when it only has to finish a job that runs in the background.
Each of these commands also prints a new address. You only need it for another browser.

Without Home Assistant it is on after `scripts/screen`, because it begins in the first mode, which changes nothing, and only the key opens the page. A page from before there was typing stays without it until you run `scripts/screen` again.
With Home Assistant its mode and its Voice switch hold instead, and that mode may be one that acts. So there it is off until you run `scripts/screen --typing on`. What this protects and what it does not: [docs/safety.md](safety.md#what-you-type-on-the-page-in-the-browser).

It goes to the session the way a spoken request does, and that way [is not documented by Anthropic](../README.md#limits).

## Talk to your sessions

```bash
scripts/speech                   # once: speech to text and a voice, about 1.5 GB, up to 20 minutes. No graphics card needed
```

Then hold the button **Hold to talk** below the page, speak, and let go. The space bar does the same while the field is empty or not in use. The browser asks once whether the page may use the microphone.

<img src="pictures/talk-page.png" width="640" alt="The home page with Just Rachel and her cows. Below it the button to hold, a line with the words: Website, two things are left, the contact page, and a last look at the menu on a phone. Two boxes: Let me read it first, Read answers aloud.">

- **With a session open** your words go to that session, word for word, as if you had typed them. That is the one that was open when you began to speak. When another one is open by the time they are written down, nothing is sent: your words
  stand in its field, and the page says whom Enter would send them to.
- **On every other page** they work as on an Echo, without a wake word: "What sessions are running?", "Tell menu to list the open bugs", "Switch to website", "Read your last response". All of it: [What you can say](../README.md#what-you-can-say). "Switch to website" also changes whom an Echo speaks to, as if you had said it there. Such a request has 1000 characters at most.
  A longer one is not sent and stays there for you to make it shorter.
- **The answer is read out** in short pieces, and the words stand beside the button. Escape or a click stops it. It reads only what you asked for from this page, also what you typed. The box "Read answers aloud" switches it off, and this browser remembers that.
- **"Let me read it first"** puts your words into the field, to mend and send them yourself.
- Escape throws it away, while you hold and also while it is written down. When something was not sent, the page says why.
- **A minute is the longest.** Then the microphone goes out, and what it heard is not sent by itself: it stands there for you to read and send. When the microphone dies while you speak, as when a headset is pulled out, nothing of it is sent.
- **A spoken yes does not count here**, only a click on Yes. While a question of a session waits, nothing that you say goes to that session, whatever the words are. They stand in its field, the question stays, and you click Yes or No, or read
  your words and press Enter. Words that you type and send there are an answer like any other, and take the question away.
- When a question comes up while no session is open, its session opens by itself. While you mend words on the home page it waits until they are sent or thrown away.
- **The voice does not say everything in a question.** Code, paths and tables are left out, and then it says that part of the question can only be read on the page. The page shows it whole.
- **A video stands still** when you press the button, and goes on when you start it again. While one plays nothing that is heard becomes a request, only what steers it, such as "pause the video".

It goes by the same mode as typing, and `scripts/screen --typing off` ends both. Your sound stays on this PC: [docs/safety.md](safety.md#when-you-talk-on-the-page). It understands and speaks English only.
Another voice: `scripts/speech --voices`.

## Who can see it

- Only this PC: the program listens on 127.0.0.1, and there is no setting for more.
- Only with the key, 43 random signs in `~/.config/talk-it-done/screen.json`, which only you can read. It never stands in an address, in the browser's history or in
  a terminal. The address that `scripts/screen` prints has a code behind the `#`, the part that a browser sends to nobody. The page trades the code for the key and keeps the key in this browser.
  The code works once and for 15 minutes, and this PC keeps only its hash.
- Whoever uses your user account on this PC, or this browser, can see it, and type or talk to your sessions. A new key: `scripts/screen --remove`, then `scripts/screen`.
- Other web pages in the same browser are refused, also when they come from another program on this PC.
- Names, answers, what you type or say and the key go into no log.

## If something is wrong

- *It says that it has no key.* Another browser, a private window, a new key, or a code that was used already or is older than 15 minutes: run `scripts/screen` and open what it prints.
- *The program does not answer.* The page goes on by itself when it is back. `scripts/doctor` says what is wrong.
- *Only its state is shown, because its guard has not checked in.* The session was open before `scripts/install`, or it runs an older Claude Code. Type something in its terminal once, or restart it.
- *No word came back whether it was taken.* Look at the session first, then send it again: `scripts/doctor` says what is wrong.
- *The button says that no program is there.* `scripts/speech` puts it there. When it was there already, `scripts/doctor` says what is wrong.
- *The microphone does not open.* Allow it for this page, beside its address. In Windows also under Settings, Privacy & security, Microphone.
- *A session is not on the list.* The same as for voice: [What can go wrong](../README.md#set-it-up).

## Take it away

`scripts/screen --remove`. `scripts/uninstall` does it too.
