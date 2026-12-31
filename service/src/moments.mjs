// When does Rachel act by herself? What the clock and the numbers say, each moment once. What the sessions do comes from desk.mjs,
// and what the user's finger does from the page. The scenes themselves: scenes.mjs
import { SCENES, timeOfDay } from './scenes.mjs';
import { localDay } from './videos.mjs';

const at = (t, now) => { const m = /^(\d+):(\d\d) ([AP])M$/.exec(t || ''); return m ? new Date(now.getFullYear(), now.getMonth(), now.getDate(), m[1] % 12 + (m[3] === 'P' ? 12 : 0), +m[2]) : null; };
const day = v => { const m = /^(\d+) of (\d+)$/.exec(v?.sprintDay || ''); return m ? { day: +m[1], of: +m[2] } : null; };
const count = x => /^\d/.test(x || '') ? parseFloat(x) : null;

// Quiet scenes, for when nothing has happened in a while: what she loves: a beagle, a book and a drive
const QUIET = ['beagle', 'read', 'jeep'], REST_MS = 45 * 60_000;

export function createMoments() {
  let was = null, voice = null, last = 0, turn = 0, post = null; const had = new Map();              // the moment -> the last time it was that one
  // v: the numbers (screen.mjs), awake: may there be sound now. -> the scene's name, or null
  function look(v, awake, now = new Date()) {
    const name = news(v, awake, now); last ||= now.getTime();
    if (name || !awake) { last = now.getTime(); return name; }
    if (now - last < REST_MS) return null;
    last = now.getTime(); return QUIET[turn++ % QUIET.length];
  }
  function news(v, awake, now) {
    const before = was, spoke = voice, h = now.getHours() + now.getMinutes() / 60, today = localDay(now), sprint = day(v), next = at(v?.nextMeeting, now);
    was = v || was; voice = awake;
    const once = (name, which = today) => had.get(name) !== which && !!had.set(name, which);
    if (spoke === false && awake && h >= 5 && h < 11 && once('morning')) return 'morning';
    if (spoke && !awake && (h >= 21 || h < 2) && once('night')) return 'night';          // by day it was the user's hand on the switch
    if (!awake || !v) return null;
    const old = post; post = sprint?.day ?? post;                     // the sprint day the user last saw: it changes at night, while voice is off
    if (next && next - now > 0 && next - now <= 5 * 60_000 && once('meeting', `${today} ${v.nextMeeting}`)) return 'meeting';
    if (now.getDay() === 5 && h >= 17 && h < 18 && once('friday')) return 'friday';
    if (sprint && sprint.day === sprint.of && now.getDay() % 6 && h >= 17 && h < 20 && once('finish')) return 'finish';
    if (old !== null && sprint && sprint.day !== old && sprint.day > 0 && once('post')) return 'post';
    if (!before) return null;                                         // nothing to compare with yet
    if (count(before.waiting) > 0 && count(v.waiting) === 0) return 'clear';
    if (count(before.usage) < 80 && count(v.usage) >= 80 && count(before.usage) !== null) return 'hot';
    return null;
  }
  // another scene played: the quiet ones wait again
  return Object.assign(look, { played: (now = new Date()) => { last = now.getTime(); } });
}

// What comes by on Just Rachel's page while the screen rests: the town at that time of the day, with and without the family, and the quiet scenes.
// 10 to 20 minutes after the last scene of any kind, within the hours of config.json. Each has its turn before one comes again
export function createPassing(random = Math.random, [start, end] = [7, 23]) {
  let from = 0, gap = 0; const seen = new Set();
  const played = (name, now = new Date()) => { from = now.getTime(); gap = (10 + 10 * random()) * 60_000; if (name && !SCENES[name]?.rank) { seen.delete(name); seen.add(name); } };
  // there: the scenes that can play now, rests: nothing on the screen, and nobody near it. -> the scene's name, or null
  function pass(there, rests, now = new Date()) {
    if (!from || now.getHours() + now.getMinutes() / 60 < start || now.getHours() + now.getMinutes() / 60 >= end) { played('', now); return null; }       // at 7 the good morning comes first
    if (!rests || now - from < gap) return null;
    const fit = there.filter(n => !SCENES[n].rank && [undefined, timeOfDay(now)].includes(SCENES[n].mood)); let fresh = fit.filter(n => !seen.has(n));
    if (!fresh.length) { const last = [...seen].findLast(n => fit.includes(n)); fresh = fit.filter(n => n !== last || fit.length === 1); for (const n of fit) seen.delete(n); }      // all had their turn: from the beginning, but not the last one at once
    return fresh[Math.floor(random() * fresh.length)] || null;
  }
  return Object.assign(pass, { played });
}
