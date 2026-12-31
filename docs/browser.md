# Your sessions in a browser

The page of the Echo Show, on the PC where your sessions run. It needs no Echo, no Home Assistant and no broker. Tried with Google Chrome only.

```bash
scripts/install                  # once, step 2 of the README
scripts/screen                   # sets the page up and prints an address that works once
```

Open the address that it prints within 15 minutes, in WSL in a browser in Windows. The next time http://127.0.0.1:4546 is enough. It is there again after a restart of the PC: in WSL once WSL runs, in Linux itself once you log in.
For another browser, or when the address is used up or too old, run `scripts/screen` again. Another port: `scripts/screen --port 4600`.

Swipe with the mouse, and click where you would tap. The page keeps its shape and grows with the window.

## What is there without voice

| There | Not there |
|---|---|
| Home, with [your day in numbers](my-day.md) if you give them | Everything that is spoken or heard |
| Sessions: each with its state, what you asked it last, and what it said last. In one of them a field to [type to it](#type-to-a-session) | The buttons that carry a session on, stop it or reopen it |
| Agents, Clock, and Videos that `scripts/play-on-show` put there | Videos that start by themselves. A new one waits until you click it |
| The cog, with both assistants. Just Rachel's home has three small films, those of the demo, until you have [her own](films.md) | Her short scenes, until you have them |

**With Home Assistant set up as well** the page is that of the Show, with all its buttons, and the field below it. Voice has to be on for both, and the guard holds.

**One page at a time.** It is in the browser or on an Echo Show, not on both: `scripts/screen` takes it, `scripts/screen --remove` gives it back to the Show, and so does `scripts/show --address`.
In two tabs the newer one has it, and the other one says so.

## Type to a session

Click Sessions, then one of them. Below the page stands a field for it. Enter sends, Shift and Enter make a new line.

<img src="pictures/typing-page.png" width="640" alt="One session in full: its name, what it was asked last and what it said. Below it a field with a typed question, the button Send, and a line that says which mode holds and how to change it.">

- **What became of it** stands above the field: that it was sent, that the session works on it, or in plain words why it was not taken. The answer stands on the page.
- **A busy session** gets your request when it is free. Until then you can drop it.
- **A session takes nothing** while its guard has not checked in, or while it waits for you in its terminal. The page says so.
- What you are typing stays when the program starts anew.

What the session may do is the **mode**. Without Home Assistant you choose it in a terminal, and the page only shows it:

```bash
scripts/screen --mode conversation     # it may read and answer, and change nothing. So it begins
scripts/screen --mode supervised       # for everything but reading it asks in its terminal
scripts/screen --mode act              # it does what you ask
scripts/screen --typing off            # no typing at all. --typing on brings it back
```

In the last mode three things still wait: **deleting, publishing and writing to a person**. The question stands above the field with Yes and No, for five minutes. Only a click counts, a typed "yes" does not.
Each of these commands also prints a new address. You only need it for another browser.

It is on after `scripts/screen`, because the first mode changes nothing and only the key opens the page. A page from before there was typing stays without it until you run `scripts/screen` again.
With Home Assistant its mode and its Voice switch hold instead. What this protects and what it does not: [docs/safety.md](safety.md#what-you-type-on-the-page-in-the-browser).

It goes to the session the way a spoken request does, and that way [is not documented by Anthropic](../README.md#limits).

## Who can see it

- Only this PC: the program listens on 127.0.0.1, and there is no setting for more.
- Only with the key, 43 random signs in `~/.config/talk-it-done/screen.json`, which only you can read. It never stands in an address, in the browser's history or in
  a terminal. The address that `scripts/screen` prints has a code behind the `#`, the part that a browser sends to nobody. The page trades the code for the key and keeps the key in this browser.
  The code works once and for 15 minutes, and this PC keeps only its hash.
- Whoever uses your user account on this PC, or this browser, can see it, and type to your sessions. A new key: `scripts/screen --remove`, then `scripts/screen`.
- Other web pages in the same browser are refused, also when they come from another program on this PC.
- Names, answers, what you type and the key go into no log.

## If something is wrong

- *It says that it has no key.* Another browser, a private window, a new key, or a code that was used already or is older than 15 minutes: run `scripts/screen` and open what it prints.
- *The program does not answer.* The page goes on by itself when it is back. `scripts/doctor` says what is wrong.
- *Only its state is shown, because its guard has not checked in.* The session was open before `scripts/install`, or it runs an older Claude Code. Type something in its terminal once, or restart it.
- *No word came back whether it was taken.* Look at the session first, then send it again: `scripts/doctor` says what is wrong.
- *A session is not on the list.* The same as for voice: [What can go wrong](../README.md#set-it-up).

## Take it away

`scripts/screen --remove`. `scripts/uninstall` does it too.
