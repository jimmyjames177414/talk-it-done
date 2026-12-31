// The numbers on the home page of the Show. They come from one file that anything may write, my-day.json: docs/my-day.md says how it looks,
// my-day.schema.json says it to a program, and examples/ has one to copy and a script that fills it. Every part of it is optional.
// Only numbers and times are taken from it. A name or a title in it has no way onto the screen, which hangs where anyone can read it.
import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const MY_DAY = process.env.TALK_IT_DONE_MY_DAY || join(homedir(), '.config/talk-it-done/my-day.json');
export const CLAUDE_USE = join(process.env.TALK_IT_DONE_STATE || join(homedir(), '.local/state/talk-it-done'), 'claude-use.json');      // written by scripts/claude-use
const OLD_MS = 24 * 3_600_000;                       // numbers older than this say nothing about today

const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const clock = d => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
const TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?$/;
// "10:00" alone is today; the whole list counts on the day of the file only
const HOUR = /^([01]?\d|2[0-3]):([0-5]\d)$/, today = (t, now) => { const [, h, m] = HOUR.exec(t), d = new Date(now); d.setHours(h, m, 0, 0); return d; };
const time = t => typeof t === 'string' && TIME.test(t) && !isNaN(new Date(t)) ? new Date(t) : null;
const count = n => Number.isInteger(n) && n >= 0 && n < 1e5, amount = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1e5;
const PARTS = {
  updated: [t => !!time(t), 'a date and time, like 2027-01-05T08:00:00'],
  openTasks: [count, 'a whole number'], pullRequests: [count, 'a whole number'], reviews: [count, 'a whole number'], hoursLeft: [amount, 'a number'],
  sprint: [s => count(s?.day) && count(s?.of) && s.of > 0 && s.day <= s.of, 'like { "day": 3, "of": 10 }'],
  meetings: [m => Array.isArray(m) && m.every(t => HOUR.test(t) || time(t)), 'a list of start times, like ["10:00", "15:30"]'],
};
// What is wrong with it, one line each. A part that is wrong is left out, and the others still count
export function faults(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return ['it is not a list of parts in { }'];
  return Object.entries(d).flatMap(([k, v]) => k === '$schema' ? [] : !Object.hasOwn(PARTS, k) ? [`"${k}" is not a part of it, and is not shown`] : v === null || PARTS[k][0](v) ? [] : [`"${k}" has to be ${PARTS[k][1]}`]);
}
// -> { data, at, problem }. problem: 'missing', 'not JSON', or null
export function readMyDay(file = MY_DAY) {
  let text, at; try { text = readFileSync(file, 'utf8'); at = statSync(file).mtimeMs; } catch { return { data: null, at: null, problem: 'missing' }; }
  try { const data = JSON.parse(text); return { data, at: time(data?.updated)?.getTime() ?? at, problem: null }; } catch { return { data: null, at, problem: 'not JSON' }; }
}

const good = (d, k) => d && typeof d === 'object' && Object.hasOwn(d, k) && d[k] !== null && PARTS[k][0](d[k]) ? d[k] : undefined;
const text = n => n === undefined ? undefined : String(Math.round(n * 10) / 10);
// What the page gets. What is not known is not in it, and the page closes the gap
//   waiting: how many sessions wait for the user, undefined when nobody can know. use: { at, percent, until } of scripts/claude-use
export function numbers({ day = null, at = null, waiting, use = null }, now = new Date()) {
  const fresh = day && at !== null && now - at < OLD_MS, d = fresh ? day : null, sprint = good(d, 'sprint'), meetings = good(d, 'meetings');
  const next = meetings?.map(t => HOUR.test(t) ? today(t, now) : time(t)).filter(t => t > now && localDay(t) === localDay(now)).sort((a, b) => a - b)[0];
  const shown = {
    sprintDay: sprint && `${sprint.day} of ${sprint.of}`, hoursLeft: text(good(d, 'hoursLeft')), openTasks: text(good(d, 'openTasks')), myPrs: text(good(d, 'pullRequests')), reviews: text(good(d, 'reviews')),
    nextMeeting: !meetings || localDay(new Date(at)) !== localDay(now) ? undefined : next ? clock(next) : 'none left',        // yesterday's list says nothing about today
    waiting: Number.isInteger(waiting) ? String(waiting) : undefined,
    usage: amount(use?.percent) && use.until > now ? `${Math.round(use.percent)}%` : undefined,
    from: fresh ? clock(new Date(at)) : undefined,
  };
  return Object.fromEntries(Object.entries(shown).filter(([, v]) => v !== undefined));
}
export function readNumbers({ file = MY_DAY, useFile = CLAUDE_USE, sessions, now = new Date() } = {}) {
  let use = null; try { use = JSON.parse(readFileSync(useFile, 'utf8')); } catch {}
  let waiting; try { const l = sessions?.(); if (l?.fresh) waiting = l.sessions.filter(s => s.reg.status === 'waiting').length; } catch {}
  const { data: day, at } = readMyDay(file);
  return numbers({ day, at, waiting, use }, now);
}
