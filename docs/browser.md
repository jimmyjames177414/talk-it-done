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

**With Home Assistant set up as well** the page is that of the Show, with all its buttons. The field below it comes after `scripts/screen --typing on`. Voice has to be on for both, and the guard holds.

**One page at a time.** It is in the browser or on an Echo Show, not on both: `scripts/screen` takes it, `scripts/screen --remove` gives it back to the Show, and so does `scripts/show --address`.
In two tabs the newer one has it, and the other one says so.

## Type to a session

Click Sessions, then one of them. Below the page stands a field for it. Enter sends, Shift and Enter make a new line.

<img src="pictures/typing-page.png" width="640" alt="One session in full: its name, what it was asked last and what it said. Below it a field with a typed question, the button Send, and a line that says which mode holds and how to change it.">

- **What became of it** stands above the field: that it was sent, that the session works on it, or in plain words why it was not taken. The answer stands on the page as text, with its file names and paths.
- **A busy session** gets your request when it is free. Until then you can drop it. Only one waits: what you type after it stays in the field.
- **A session takes nothing** while its guard has not checked in, or while it waits for you in its terminal. The page says so. [A question with choices](#answer-its-question) you can answer here.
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

## Answer its question

Sometimes a session stops with a question and a few choices. Open that session: the question stands below the page with every choice, in place of the field.

<img src="pictures/question.png" width="640" alt="One session in full, and below it its question: which database should the website use? Three buttons, SQLite, Postgres and None yet, each with a line about it, a field for an answer in your own words, and a line that says that the question stands in the terminal too.">

- **A click on a choice answers.** Where you may take several, choose them and click Send. Or write an answer of your own. Several questions come one after the other, and all go together at the end. Code or a drawing that belongs to a choice stands below it.
- **It stands in the terminal of the session too**, and the first answer counts. If that was at the PC, the page says so. "It goes on" stands there only once the session has your answer.
- If you are writing an answer in the terminal at that moment, the click here wins and what you wrote there is lost. What you go on typing there lands in the prompt of the session.
- It works in every mode, as long as typing is on. An answer is [no yes to deleting, publishing or writing to a person](safety.md#questions-with-choices).
- **Your own words count like a request typed here**, so the mode of this page holds for what follows, until you type in the terminal: in "Conversation only" the session may only read from then on. A click on a choice changes nothing of that kind.
- **Only these questions.** When a session asks whether it may run a command or change a file, and when it shows a plan, you answer in its terminal.

This rests on a hook that waits beside the question. That the question stands in the terminal meanwhile was seen with Claude Code 2.1.358, and its documentation does not promise it. If an update changes that,
the question may no longer be seen at the PC while the hook waits. Then take the entry with `question-hook.mjs` out of `~/.claude/settings.json`: everything else goes on without it. A session that was open before the install may need a restart: that was not tried.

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
- *A session has a question, and the page does not show it.* `scripts/doctor` says whether the hook for questions is there. After an update of Talk It Done run `scripts/install` once.
- *A session is not on the list.* The same as for voice: [What can go wrong](../README.md#set-it-up).

## Take it away

`scripts/screen --remove`. `scripts/uninstall` does it too.
