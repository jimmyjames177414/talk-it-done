// How much of your Claude plan is used, for the home page of the Show. Claude Code tells it to one place only: the command of your status line
// (https://code.claude.com/docs/en/statusline, rate_limits). So this is one: it keeps the percentage, and prints a short line, or that of the
// status line you have already. Pro, Max and the like only; with an API key there is no such number, and the page leaves it out.
//   In ~/.claude/settings.json:  "statusLine": { "type": "command", "command": "~/talk-it-done/scripts/claude-use" }
//   With one of your own:        "command": "~/talk-it-done/scripts/claude-use ~/my-status-line.sh"
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CLAUDE_USE } from '../service/src/my-day.mjs';
import { writeAtomic } from './lib.mjs';

const said = readFileSync(0, 'utf8'), [own, ...args] = process.argv.slice(2);
let d = null; try { d = JSON.parse(said); } catch {}
const now = d?.rate_limits?.five_hour, percent = now?.used_percentage;
// Every session writes the same number, so the last one to write is right. It holds until the five hours are over, half an hour when nobody says when
if (typeof percent === 'number' && percent >= 0) try {
  mkdirSync(dirname(CLAUDE_USE), { recursive: true, mode: 0o700 });
  writeAtomic(CLAUDE_USE, JSON.stringify({ at: Date.now(), percent, until: now.resets_at > 0 ? now.resets_at * 1000 : Date.now() + 1_800_000 }));
} catch {}                                             // a status line never fails on it
if (own) { const r = spawnSync(own, args, { input: said, stdio: ['pipe', 'inherit', 'inherit'] }); process.exitCode = r.status ?? 1; }
else console.log([d?.model?.display_name, typeof percent === 'number' ? `${Math.round(percent)}% of the plan used` : ''].filter(Boolean).join(', '));
