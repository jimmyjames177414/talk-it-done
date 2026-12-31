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

## What you type on the page in the browser

- It goes the way of a spoken request: through the same guard, in the same modes, with the same commands that wait for a yes, and the same holes. The guard holds from the first tool call until you type in the
  terminal of that session. The page is not that terminal. So after one request in "Conversation only" the session stays read-only until you type there, also for a job it had begun before.
- **Without Home Assistant the mode is "Conversation only"** until you choose another one in a terminal: `scripts/screen --mode supervised` or `--mode act`. The page shows the mode and cannot change it.
  A mode that is not known counts as "Conversation only". With Home Assistant its mode and its Voice switch hold for typing too, and typing is off until you run `scripts/screen --typing on`.
- **A yes is a click** on the button under the question, on this page. A typed "yes" does not count. Above the question stands in fixed words what the yes allows, and the question stands there whole, as the session
  wrote it. Without a question there is no Yes. If the session has said something else since, the yes is not sent. That the question is true is the word of the session.
- **A session in "Acts without a yes" could click its own Yes.** It runs as you, so it can reach the key of the page and do what the page does. The guard refuses its calls that name the folders `talk-it-done` in `~/.config` and
  `~/.local/state`, for reading too, but it only looks at the words of a command. In "Conversation only" it cannot do that: there it may only read, and not these files.
- Answers on this page keep their file names, paths and addresses. Only what has the shape of a key is taken out.
- `scripts/screen --typing off` and `scripts/screen --remove` end it, also in the middle of a task: a session that works on a typed request may only read from then on.
- Only the page itself can send: it needs its key, and only the tab that has the page now is heard. What other web pages and other tabs send is refused. A program that runs as you can read that
  key, as it can read all your files: this is no wall against it.
- What you type goes to the session as text and never into a shell. It has 4000 characters at most, control signs are taken out, and no log has it.

## What calls you

- A notification of [the page in the browser](browser.md#it-calls-you) stands on your screen with the name of a session and a few of its words, cleaned like all that is spoken. That cleaning does not find every secret. Your system may show it on the lock screen and keep it in a list:
  that is up to its settings. A tick on the page hides names and words. The browser makes the notification itself, and nothing goes over the network for it.
- A click on it only opens the session. It answers nothing and allows nothing.
- A yes after "What did I miss?" allows nothing before the question itself was said again, because that summary can name the questions of several sessions.
- "What did I miss?" can be asked by anybody who is heard, like "Read your last response".

## What stays on your PC, and what goes out

| | |
|---|---|
| Your voice | With an Echo Show or a headset it is turned into text on this PC. A phone does it itself or asks your Home Assistant, as you set it up |
| The words of your request, and the files a session reads | To Anthropic, as with everything you type into Claude Code |
| An Echo that still runs Alexa | Your words and the spoken answers pass through Amazon |
| The scripts | Download programs and models once, from GitHub, PyPI, npm, Hugging Face and your package manager |
| Talk It Done itself | Sends nothing to its author or to anybody else. It has no statistics |

- Every message is signed and tied to its topic, and counts once, for ten seconds. **MQTT and the Show's voice connection are not encrypted**: use a home network you trust.
- Code, paths, links and likely secrets are taken out before anything is spoken. That is a filter, not a promise. When a spoken question does not say all that your yes would allow, that is said before it.
- The Show hangs where everybody can read it. Session names and answers stand on it.
