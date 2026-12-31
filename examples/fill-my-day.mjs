#!/usr/bin/env node
// An example that fills my-day.json from two things many people have: GitHub (with its program gh, signed in) and a calendar file (.ics). Copy it and make
// it yours; anything that writes the same few numbers will do. What it cannot get it leaves out, and the page closes the gap.
//   node examples/fill-my-day.mjs [--calendar ~/calendar.ics] [--tasks ~/todo.md]        --tasks counts the lines that begin with "- [ ]"
//   Every quarter of an hour, with cron:   */15 * * * * node ~/talk-it-done/examples/fill-my-day.mjs --calendar ~/calendar.ics
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { MY_DAY, faults } from '../service/src/my-day.mjs';

const { values: opt } = parseArgs({ options: { calendar: { type: 'string' }, tasks: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } } });
const attempt = f => { try { return f(); } catch (err) { console.error(`left out: ${err.message.split('\n')[0]}`); return undefined; } };
const count = (...query) => JSON.parse(execFileSync('gh', ['search', 'prs', '--state=open', '--limit=100', '--json=number', ...query], { encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'pipe'] })).length;
const two = n => String(n).padStart(2, '0'), local = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}:00`;

// Single events with a time, today. Repeating events and other time zones than UTC or this PC's need a real calendar library
export function starts(ics, now = new Date()) {
  const today = local(now).slice(0, 10);
  return [...ics.replace(/\r?\n[ \t]/g, '').matchAll(/^BEGIN:VEVENT$([\s\S]*?)^END:VEVENT\r?$/gm)].flatMap(([, event]) => {
    const [, y, m, d, h, min, z] = /^DTSTART[^:\n]*:(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)\d\d(Z?)/m.exec(event) || []; if (!y) return [];
    const at = local(z ? new Date(Date.UTC(y, m - 1, d, h, min)) : new Date(y, m - 1, d, h, min));
    return at.startsWith(today) ? [at] : [];
  }).sort();
}

if (process.argv[1] === import.meta.filename) {
  const day = {
    updated: local(new Date()),
    pullRequests: attempt(() => count('--author=@me')), reviews: attempt(() => count('--review-requested=@me')),
    openTasks: opt.tasks && attempt(() => readFileSync(opt.tasks, 'utf8').split('\n').filter(l => /^\s*- \[ \]/.test(l)).length),
    meetings: opt.calendar && attempt(() => starts(readFileSync(opt.calendar, 'utf8'))),
  }, text = `${JSON.stringify(day, null, 2)}\n`, wrong = faults(JSON.parse(text));
  if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
  if (opt['dry-run']) console.log(text);
  else { mkdirSync(dirname(MY_DAY), { recursive: true, mode: 0o700 }); writeFileSync(`${MY_DAY}.new`, text, { mode: 0o600 }); renameSync(`${MY_DAY}.new`, MY_DAY); console.log(`wrote ${MY_DAY}`); }
}
