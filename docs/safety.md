# Safety

What a session may do after a request depends on the mode you choose: the table is in the [README](../README.md#safety). Home Assistant holds the mode. Without Home Assistant the terminal does,
for [what you type on the page in the browser](browser.md#type-to-a-session).

## What waits for a yes

- **Deleting, publishing and writing to a person wait for a yes, in every mode that may act.** It counts once, for that one kind of action, for five minutes. The guard knows the
  usual commands for the three (`hooks/undoable.mjs`): `rm`, `git push`, `gh pr merge`, `npm publish`, `vercel`, `firebase deploy`, `scp`, `curl -X POST` and many more. **It is a net with holes.** A tool it has never heard of, a
  script with a harmless name, and a file that is overwritten get through, and there only Claude's own question stands before it. Messages between your own Claude sessions count as work, not as writing to a person.
- **A yes does not prove who spoke.** Anybody who is heard can say it. In "Acts without a yes" whatever is heard can run commands, also a guest or the television.
- **The Voice switch** in Home Assistant turns everything off, also in the middle of a task: that session may only read from then on.
- Once you spoke to a session, or typed to it on the page, it stays guarded until you type in its terminal. If the guard cannot run, every tool call there is blocked.
- Talk It Done never starts or reopens a session with permissions switched off, and never tries to get round Claude Code's own setting for messages from other sessions.
- The guard needs Claude Code 2.1.295 or later: from then on a hook can say that a tool call is blocked when the hook itself fails or hangs
  ([onFailure](https://code.claude.com/docs/en/hooks#block-the-action-when-a-hook-fails)). `scripts/install` and `scripts/doctor` check it, and a session that still runs an older one
  gets no requests.

## Questions with choices

A session can stop with a question and a few choices. It stands in its terminal, and it can be answered from elsewhere too: the first answer counts.

| Where | When it counts |
|---|---|
| A click on the page in the browser | In every mode, while typing is on: whoever has the key of the page sits at this PC |
| Own words on that page | The same, and then the guard holds as after a request typed there |
| By voice with an Echo, a phone or a headset, or a tap on an Echo Show | Only in "Acts without a yes", because anybody in the room can speak or tap |
| Spoken [on the page in the browser](#when-you-talk-on-the-page) | Never. The words go into the field of the question, for you to read and send. Then they are own words |

- **An answer is no yes.** Before an answer goes out by voice, by a tap on a Show, or in your own words from the page, the guard is laid over the rest of that turn, also when you typed the request in the terminal. After "Yes, delete it"
  too it holds back the usual commands that delete, publish or write to a person, and the session has to ask for that yes. A yes you gave before ends with the answer. It holds until you type in the terminal of that session again, also
  when the answer from there came too late. When the guard cannot be set, or has not checked in, nothing is sent.
- **Own words from the page count like a request typed there**, so the mode of the page holds for what follows: in "Conversation only" the session may only read from then on. **A click on a choice of the page** counts like a key at the
  PC: it sets no guard, and in a turn you typed in the terminal only Claude Code's own rules hold.
- **Not by voice, and not on a Show:** a question that speaks of deleting, publishing, sending, paying or giving rights, in its words, its choices or what stands below them. It says that this one is answered on the page or at the PC.
  The same for one that cannot be heard whole: with file names, code, a drawing beside a choice, or letters of another script. A Show also leaves out the buttons when a question does not fit on it with all its choices.
- **That goes by a list of words, and it is a net with holes.** It is mostly English. It refuses many a harmless question, and one that hides what it is about gets through. What stands behind it is the guard, which has holes of its own.
- **What you said has to be clear.** By voice a choice counts by its number, by its whole text, or by a part that fits no other choice. A choice with a word such as "not", "never" or "without" counts only by its number or its whole
  text. A number that could be the place of one choice and stand in the text of another counts as neither. In doubt nothing is sent, and the question is asked again. An answer without a
  name counts only for a question that was read out on that Echo. Any other one is read out first, and then you say it again. When more than one session asks, it is for the question that was read out last there, or for the session you
  spoke to on that Echo after it, and the reply says whose it was. If it fits both, it asks back. It cannot tell a word that was heard wrong from one that was meant.
- **For Claude it is your own word.** It cannot see that an answer came by voice or from the page.
- Words from before a question are no answer to it. What you are writing when it goes, because somebody answered it elsewhere or the next one came, stays where it is, and Enter sends it nowhere.
- Only whole answers go out: to this very question, sealed, and once. If anything goes wrong, the question stays in the terminal.
- When a session asks whether it may do something, or shows a plan, that is never answered from here.
- While it is open, the question lies in a file in `~/.local/state/talk-it-done` that only you can read. No log has it, nor the answer.

## What you type on the page in the browser

- It goes the way of a spoken request: through the same guard, in the same modes, with the same commands that wait for a yes, and the same holes. The guard holds from the first tool call until you type in the
  terminal of that session. The page is not that terminal. So after one request in "Conversation only" the session stays read-only until you type there, also for a job it had begun before.
- **Without Home Assistant the mode is "Conversation only"** until you choose another one in a terminal: `scripts/screen --mode supervised` or `--mode act`. The page shows the mode and cannot change it.
  A mode that is not known counts as "Conversation only". With Home Assistant its mode and its Voice switch hold for typing too, and typing is off until you run `scripts/screen --typing on`.
- **A yes is a click** on the button under the question, on this page. A typed "yes" does not count for it. Above the question stands in fixed words what the yes allows, and the question stands there whole, as the session
  wrote it. Without a question there is no Yes. If the session has said something else since, the yes is not sent. That the question is true is the word of the session.
- **A session in "Acts without a yes" could click its own Yes.** It runs as you, so it can reach the key of the page and do what the page does. The guard refuses its calls that name the folders `talk-it-done` in `~/.config` and
  `~/.local/state`, for reading too, but it only looks at the words of a command. In "Conversation only" it cannot do that: there it may only read, and not these files.
- Answers on this page keep their file names, paths and addresses. Only what has the shape of a key is taken out.
- `scripts/screen --typing off` and `scripts/screen --remove` end it, also in the middle of a task: a session that works on a typed request may only read from then on.
- Only the page itself can send: it needs its key, and only the tab that has the page now is heard. What other web pages and other tabs send is refused. A program that runs as you can read that
  key, as it can read all your files: this is no wall against it.
- What you type goes to the session as text and never into a shell. It has 4000 characters at most, control signs are taken out, and no log has it.

## When you talk on the page

- What you say there goes by all the rules above, and the session is told that it was spoken. **A spoken "yes" there is no yes to deleting, publishing or writing to a person**, whoever says it and in whatever words: that yes is a click. When a session ends with any other question, such as "Shall I do that?", a "yes" is an ordinary word and is sent to it like the rest. While a question waits for it, or one with choices, nothing spoken on the page goes to that session, only into its field. In "Acts without a yes" everything else that is heard while the
  button is held can run commands.
- **The microphone is open only while you hold the button**, or the space bar. It goes out when you let go, press Escape, leave the window, or after a minute. What it heard is sent only when you let go: after a minute, or when the microphone dies, nothing is sent by itself.
- **The sound goes from the browser to the speech program on this PC and nowhere else**, and lies in memory only: in no file on the disk and in no log. The words are in no log either. That holds for the programs as `scripts/speech` sets them up now; `scripts/doctor` says when yours are older. One exception, and only you can switch it on: `scripts/heard on` keeps the sound of
  every request on this PC for a day, these too.
- Both speech programs listen on 127.0.0.1, without a key: any program on this PC can ask them for words or for a voice.
- The sound has the same door as what you type: the key, this PC's own address, and only the tab that has the page now. It takes one form of sound, a minute at most, one at a time, and 20 in a minute. The browser gives the microphone to this page alone, not to
  the page inside it on which the answers stand.
- While a video plays on the page, what is heard does not become a request.
- An answer that is read out can be heard by whoever is in the room. Code, paths, links and likely secrets are taken out before, as for an Echo.

## What calls you

- A notification of [the page in the browser](browser.md#it-calls-you) stands on your screen with the name of a session and a few of its words, cleaned like all that is spoken. That cleaning does not find every secret. Your system may show it on the lock screen and keep it in a list:
  that is up to its settings. A tick on the page hides names and words. The browser makes the notification itself, and nothing goes over the network for it.
- A click on it only opens the session. It answers nothing and allows nothing.
- A yes after "What did I miss?" allows nothing before the question itself was said again, because that summary can name the questions of several sessions. An answer to a question with choices is not taken either before it was read out with them,
  unless you name the session. The same after the answer of another session that asks you something was read out.
- "What did I miss?" can be asked by anybody who is heard, like "Read your last response".

## What stays on your PC, and what goes out

| | |
|---|---|
| Your voice | With an Echo Show, a headset or the page in the browser it is turned into text on this PC. A phone does it itself or asks your Home Assistant, as you set it up |
| The words of your request, and the files a session reads | To Anthropic, as with everything you type into Claude Code |
| An Echo that still runs Alexa | Your words and the spoken answers pass through Amazon |
| The scripts | Download programs and models once, from GitHub, PyPI, npm, Hugging Face and your package manager |
| Talk It Done itself | Sends nothing to its author or to anybody else. It has no statistics |

- Every message is signed and tied to its topic, and counts once, for ten seconds. **MQTT and the Show's voice connection are not encrypted**: use a home network you trust.
- Code, paths, links and likely secrets are taken out before anything is spoken. That is a filter, not a promise. When a spoken question does not say all that your yes would allow, that is said before it.
- The Show hangs where everybody can read it. Session names and answers stand on it.
