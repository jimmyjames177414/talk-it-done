# Your day in numbers

The home page of the Show can have open tasks, pull requests, reviews, hours left, the day of your sprint and the next meeting. All of them come from one file that
anything may write: `~/.config/talk-it-done/my-day.json`.

```json
{
  "openTasks": 5,
  "pullRequests": 2,
  "reviews": 1,
  "hoursLeft": 12.5,
  "sprint": { "day": 6, "of": 10 },
  "meetings": ["10:00", "15:30"]
}
```

- Every part is optional. What is missing is not on the page, and the rest moves together. No file at all is fine too: then the time stands there, and your sessions.
- Only numbers and times are taken. A name or a title in the file never gets onto the screen, which hangs where anybody can read it.
- `"updated": "2027-01-05T08:00:00"` says when the numbers were true; without it the date of the file counts. After 24 hours they are not shown any more, and meetings only on their own day.
- A meeting is a time of today, or a date and time like `2027-01-05T10:00:00`. Times without a zone are this PC's own.

`scripts/my-day` says whether the file is right and what the Show makes of it. [my-day.schema.json](../my-day.schema.json) says the same to an editor,
[examples/my-day.json](../examples/my-day.json) is one to copy. It has no date in it: it counts for the day you save it.

[examples/fill-my-day.mjs](../examples/fill-my-day.mjs) fills it from GitHub (`gh`), a calendar file (`.ics`) and a list of tasks. Copy it and make it yours.

**Who waits for you** is not in this file: it comes from the session list. **How much of your Claude plan is used** comes from Claude Code's
[status line](https://code.claude.com/docs/en/statusline), the only place it is told: put `scripts/claude-use` there, as the head of that script says.
