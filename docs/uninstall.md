# Take it out

In this order, those you used:

```bash
scripts/headset --remove
scripts/show --remove
scripts/speech --remove
scripts/home-assistant --remove
scripts/uninstall                # or, with the secret, the passwords and the settings: scripts/uninstall --purge
```

- Each one works also when Home Assistant does not run any more. It then says what is left in there.
- **What stays:** `~/.local/share/talk-it-done`, with the programs, voices and videos, and with the Home Assistant from `scripts/home-assistant` and what you entered in it. To delete
  all of it: `rm -r ~/.local/share/talk-it-done`.
- **Also stays:** `~/.local/state/talk-it-done/backup`, copies of your Claude Code settings from before each change, with any key that stood in them. `rm -r ~/.local/state/talk-it-done ~/.cache/talk-it-done-headset`
  deletes them and the model of the headset.
- If you put `scripts/claude-use` into your status line, take `statusLine` out of `~/.claude/settings.json` yourself, before you delete the folder of this repo.
- **After `--purge` nothing on this PC has the login of that Home Assistant any more.** If you install again and kept the folder, `scripts/home-assistant` says so, and how to begin anew.
- Two models stay in `~/.cache/huggingface`, where other programs may use them too.
- With a Home Assistant of your own, `scripts/uninstall` lists what to remove in there by hand.
- It does not bring Alexa back onto an unlocked Show: [which-show.md](which-show.md#what-can-go-wrong).
