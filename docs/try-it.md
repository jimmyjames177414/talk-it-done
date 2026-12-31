# Try it by typing

Before you buy, unlock or connect anything: Home Assistant has a window to type to an assistant, and Talk It Done answers there. It goes the same way as a spoken request, with the
same guard, the same modes and the same questions. Tried with Home Assistant 2026.12 and a real Claude Code session.

You need steps 1 to 3 of the [README](../README.md#set-it-up).

1. Start `claude` in a second terminal. In WSL: inside WSL. A session that was open before `scripts/install` has to be restarted.
2. `scripts/doctor --copy-ha-password` puts the password on the clipboard. Open http://127.0.0.1:8123 and sign in as `home`.
3. Open **Talk It Done** on the left. Your session stands there, with "Voice can reach it". Switch **Voice control** on: typing needs it too.
4. Tap the speech bubble at the top right, or press the key A. In a narrow window it is in the menu with the three dots. Under "Assist" it should say **Talk It Done**; if not, choose it there.
5. Type:

| Type | What you see |
|---|---|
| What sessions are running? | Their names, and what each does |
| What are you working on? | The last thing you asked the session |
| Which files are in this folder? | The session looks, and its answer comes back here |
| Create a file called hello.txt | It says that it may not: the mode is **Conversation only** until you choose another one on the dashboard |

An answer may take as long as Claude needs. After 50 seconds it says that it is still working, and the answer comes later under **Notifications** in Home Assistant, unless you chose a
speaker.

`scripts/home-assistant` makes the assistant for this. With a Home Assistant of your own it is [step 7 there](home-assistant-setup.md#7-the-assistant-2-minutes).
