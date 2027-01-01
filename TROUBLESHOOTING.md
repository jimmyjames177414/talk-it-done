# Troubleshooting

Start with `scripts/doctor`. It checks each link in the chain and prints the fix under anything that fails. The service's own log
is `journalctl --user -u talk-it-done -n 50`. It never holds what you said or what Claude answered.

| You hear or see | Why | Do this |
|---|---|---|
| "Talk It Done is switched off" | It is outside the hours of Voice (7:00 to 23:00), or it was switched off by hand today, or Home Assistant started less than half a minute ago | Switch it on in the dashboard |
| Still "switched off" with the switch on | The PC has not heard from Home Assistant for 70 seconds, or its clock went backwards | `scripts/doctor`, line "Home Assistant" |
| "The PC is not connected" | The service is down, WSL is down, or the broker login is wrong | `systemctl --user status talk-it-done`, then `scripts/doctor` |
| "The PC did not answer" | The service is up but busy or stuck | The log, then `systemctl --user restart talk-it-done` |
| "I can only give you the status of ..." | That session's guard has not checked in | Type anything in that session, or restart it. If it never changes, `scripts/doctor` says why under "Running sessions": an older Claude Code, or an account that blocks hooks |
| "... is waiting for you at the PC" | Claude wants a yes, or has a question | Answer it at the PC. Voice can answer [some questions with choices](docs/safety.md#questions-with-choices), in "Acts without a yes" only |
| "... has not confirmed yet" | Claude Code did not take the prompt within seven seconds | Look at the session. After two minutes Talk It Done gives up and says so |
| "I could not reach ..." | The session takes no messages, or refuses them | `scripts/doctor`, lines "messages". Update Claude Code (`claude update`) and restart that session |
| "I found no Claude Code sessions folder" | Claude Code has never run on this PC as this user | Start `claude` once in a terminal |
| A session asks at the PC before it takes your words | Claude Code's own setting for messages from other sessions | [docs/settings.md](docs/settings.md#messages-from-other-sessions) |
| "That request was too old" | More than ten seconds between speaking and arriving | Usually the PC waking up. Say it again |
| No answer is spoken | Quiet hours, "silent", or no speaker for it | Check both settings, then press **Test speaker** |
| A typed edit asks "this was asked for by voice" | You spoke to that session and have not typed in it since, or the spoken prompt is still on its way | Say yes if it is yours. The next thing you type in it ends this |
| The Show hears you and does not answer, or does not hear you | The speech programs or the connection to it | `scripts/doctor`, lines "hears", "speaks" and "the Show". Then `journalctl --user -u talk-it-done-hears -n 20` |
| "nothing answers at ... port 16700", but the Show's settings page (`http://<its address>:28931/`) opens | The Show takes one voice connection at a time, and another computer may hold it | Close that one, or pull the Show's power for ten seconds, then `scripts/show --address <its address>` |
| The headset does not hear "Computer" | A call, music, no connection, Voice off, or switched off | `scripts/doctor`, line "the headset service". If it says that it listens: `journalctl --user -u talk-it-done-headset -n 20`. "the loudest in the first 30 s" should be above -40 dB when you spoke. "not the word" means that the second look did not find it |
| Two falling tones in the headset | A request was broken off or could not be sent | Say it again |
| A number is not on the Show's home page | Nobody gave it, or it is older than a day | `scripts/my-day` says what is in the file, [docs/my-day.md](docs/my-day.md) how it looks |
| "I only heard the word ..." | One stray word: nothing was sent | Say the whole request |
| It goes on listening after your last word | A video or another voice in the room | Tap the Show: [docs/screen.md](docs/screen.md#a-tap-while-it-listens) |
| The home of Just Rachel is a yard and has no cows | Her films are not there, or not all three lights of the ginger home | [docs/films.md](docs/films.md). `scripts/doctor` counts them |
| "That may have been the video" | One was playing on the Show and did not stand still for you, so what it heard may be the video | "Computer, pause the video", then ask. Or "stop the video" |
| A tap on a session does nothing, "Voice is off" | The buttons need Voice, like everything spoken | Switch Voice on in Home Assistant |
| "has moved on, so nothing was done" | The session changed between the picture and your finger | Look at the page again |
| A new video did not play | Voice was off | "Computer, play the latest video", or `scripts/play-on-show <file> --again` |
| "expired" right after the PC wakes | WSL's clock was behind | It corrects itself within 20 seconds |

## Everything is guarded and you want it to stop now

`rm ~/.local/state/talk-it-done/voice/*.json` ends every voice turn at once. `scripts/uninstall` removes the hook altogether.

