# What it needs from you

Everything Talk It Done reads that is not part of it.

| Data | Needed | File and format | What fills it | Without it |
|---|---|---|---|---|
| Your Claude Code sessions | **yes** | `~/.claude/sessions/*.json` and the transcripts in `~/.claude/projects` | Claude Code itself | Nothing works |
| The way into a session | **to talk or type to one** | the socket each session names in that file | Claude Code itself | You see and hear what a session does, and no request reaches it |
| The guard hook | **to talk or type to one** | seven entries in `~/.claude/settings.json` | `scripts/install` | Status only: nothing is ever sent to a session without it |
| The hook for questions | no | one entry in `~/.claude/settings.json` | `scripts/install` | A question with choices can be answered at the PC only |
| Secret, broker login, settings | **yes** | `~/.config/talk-it-done/config.json` | `scripts/install`, then `scripts/settings` | The service does not start |
| Home Assistant with a Mosquitto broker | **for an Echo, a phone or a headset** | its address, `mqtt.url` in `config.json` | `scripts/home-assistant`, or your own | No Echo, no phone and no headset: your sessions stand in a browser (`scripts/screen`), there you type or talk to them, and it calls you |
| Speech to text, text to speech | no | two programs on this PC | `scripts/speech` | You cannot talk on the page in the browser, only type, and an Echo without Alexa neither hears nor speaks |
| The address of your Echo Show | no | `~/.config/talk-it-done/show.json` and `screen.json` | `scripts/show --address` | No Show: `scripts/screen` has its page in a browser on this PC |
| Your day in numbers | no | `~/.config/talk-it-done/my-day.json` ([docs/my-day.md](my-day.md)) | any program of yours, or you | The home page has the time and your sessions, and no numbers |
| How much of your Claude plan is used | no | `~/.local/state/talk-it-done/claude-use.json` | `scripts/claude-use`, as your status line | The home page has no "Claude use" |
| Videos | no | any `.mp4` | `scripts/play-on-show` | The page Videos is empty |
| The films of Just Rachel | no | `~/.local/share/talk-it-done/scenes/*.mp4` ([docs/films.md](films.md)) | one download, or your own | On a Show her home is the yard in place of the pasture with the cows, in a browser it has the three small films of the demo. She plays no scenes |
| How many programs play sound or video now | no | the media sessions of Windows, a number only | Windows itself, when this PC runs WSL | A tap while the Show listens ends the listening, and pauses nothing |
| tmux around your sessions | no | start `claude` inside `tmux` | you | "Stop" works at the PC only, and a closed session cannot be reopened by voice |

`scripts/doctor` checks each line of this table on your PC and says what is missing. Every number you do not give is simply not there: the page closes the gap.
