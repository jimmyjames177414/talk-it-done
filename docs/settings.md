# Settings

`scripts/settings` shows all of them with what each is now.

| Setting | Default | Change it |
|---|---|---|
| Wake word that the Show and the headset tips say | computer | `scripts/settings --wake-word alexa`. The Echo itself has to listen for the same word: [show.md](show.md#the-wake-word) |
| Hours of the little scenes, and of the loaded voice | 07:00 to 23:00 | `scripts/settings --hours 06:30-22:00` |
| Hours of Voice, its switch, quiet hours | 07:00 to 23:00 | Home Assistant, dashboard Talk It Done |
| What a spoken request may do | read only | Home Assistant, Mode |
| Answering a session's question by voice or on a Show | off | Home Assistant, Mode: only in "Acts without a yes" ([safety.md](safety.md#questions-with-choices)) |
| Answering it on the page in the browser | on while typing is on | `scripts/screen --typing off` |
| What is announced | everything of the sessions you spoke to | Home Assistant, Notifications |
| What may call you from [the page in the browser](browser.md#it-calls-you) | all | With Home Assistant its Notifications. Without it `scripts/settings --notifications all`, `finished` (only what is done), `attention` (only what needs you) or `silent` |
| Quiet hours, when nothing calls you there | none | With Home Assistant its quiet hours. Without it `scripts/settings --quiet-hours 22:00-07:00`, or `none` |
| Whether the page calls you, for which sessions, how loud, and whether names are hidden | off, all that need you, the done ones you asked for here, half, shown | "Calls" above the page, for each browser |
| Session that hears you when you name none | the one you spoke to last | `scripts/settings --default-session website`, or `none` |
| Your own name for a session | none | `scripts/settings --alias site=menu-redesign` |
| Voice | `piper-ljspeech-high` | `scripts/speech --voices` lists them, `scripts/speech --voice <name>` takes one |
| Assistant on the Show | Just Rachel | the cog on the Show |
| Colour of Just Rachel's cows | ginger | the cog on the Show, once [her films](films.md) are there |
| Little scenes on the Show | on | `scripts/settings --scenes off`. The film of the home stays, without the small things in it |
| Address of the Show | none | `scripts/show --address <address>` |
| Headset at this PC | off | `scripts/headset --name "<a part of its name>"`, off again with `--remove` |

They stand in `~/.config/talk-it-done/`. `config.json` there holds the secret and the broker password: keep it to yourself.

A login of Claude Code beside the main one (`~/.claude-work`, started with `CLAUDE_CONFIG_DIR`) gets the guard with `scripts/install --login work`.

## Messages from other sessions

Talk It Done gives a session your words as Claude Code passes a message between two sessions of yours. Whether they are taken is up to Claude Code's own setting
[crossSessionInbound](https://code.claude.com/docs/en/settings-reference#crosssessioninbound). `scripts/doctor` says what yours does. A session that was started
with permissions switched off asks at the PC first, unless you set it to `accept`. That is your decision: it then holds for every program of yours that sends such messages.
