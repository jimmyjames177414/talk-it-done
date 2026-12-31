// The shelf: small copies of the videos Claude made, for the Show. scripts/play-on-show puts them there, screen.mjs sends them over.
//   ~/.local/state/talk-it-done/screen/videos/<id>.mp4, <id>.jpg and list.json, newest first:
//   { id, name, part, day: '2026-12-29', at, seconds, from }     from: the file it was made of, so that it is not made twice
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';

export const SHELF = join(process.env.TALK_IT_DONE_STATE || join(homedir(), '.local/state/talk-it-done'), 'screen/videos'), LIST = join(SHELF, 'list.json');
export const FILMS = process.env.TALK_IT_DONE_FILMS || join(homedir(), '.local/share/talk-it-done/scenes');       // Rachel's scenes, see scenes.mjs
export const KEEP_DAYS = 14;
export const shelf = (list = LIST) => { try { return JSON.parse(readFileSync(list, 'utf8')); } catch { return []; } };
export const localDay = (d = new Date()) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');

// What to call it, from its file name: "whats-new-2026-12-29-night.mp4" is "What's new", the night one, of that day
export function title(path, made) {
  const base = basename(path).replace(/\.mp4$/i, ''), date = /\d{4}-\d\d-\d\d/.exec(base)?.[0];
  const words = base.replace(date || '\0', ' ').replace(/[-_\s]+/g, ' ').replace(/[^\p{L}\p{N} ]/gu, '').trim(), part = /(?:^| )(morning|midday|night|evening)$/i.exec(words)?.[1] || '';
  const rest = words.slice(0, words.length - part.length).trim().replace(/^whats new/i, "What's new").replace(/ week of\b/i, '').slice(0, 40).trim();
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  return { name: rest.startsWith("What's") ? rest : cap(rest) || 'Video', part: cap(part), day: /week of/i.test(words) || !date ? localDay(made) : date };
}
// The one the user means: the newest, or that of a part of the day, or of a day ("yesterday", "monday")
export function find(list, { part, day } = {}, now = new Date()) {
  const back = n => { const d = new Date(now); d.setDate(d.getDate() - n); return d; }, NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const want = !day ? null : localDay(day === 'today' ? now : day === 'yesterday' ? back(1) : back((now.getDay() - NAMES.indexOf(day) + 6) % 7 + 1));
  return list.find(v => (!want || v.day === want) && (!part || v.part.toLowerCase() === part)) || null;
}
