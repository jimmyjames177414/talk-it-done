// The numbers on the home page: what my-day.json may say, what comes of it, and what never does (service/src/my-day.mjs)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { faults, numbers, readNumbers } from '../service/src/my-day.mjs';
import { page } from '../service/src/screen.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'talk-day-')), REPO = resolve(import.meta.dirname, '..'); after(() => rmSync(ROOT, { recursive: true, force: true }));
const NOW = new Date(2027, 0, 5, 14, 0), at = NOW - 3_600_000, on = (h, m = 0, d = 5) => `2027-01-0${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
const DAY = { openTasks: 3, pullRequests: 4, reviews: 2, hoursLeft: 12.54, sprint: { day: 6, of: 8 }, meetings: [on(16), on(9), on(15, 30)] };
const says = (more = {}, x = {}) => numbers({ day: { ...DAY, ...more }, at, waiting: 3, use: { percent: 41.2, until: NOW.getTime() + 1 }, ...x }, NOW);

test('all of it', () => { assert.deepEqual(says(), { sprintDay: '6 of 8', hoursLeft: '12.5', openTasks: '3', myPrs: '4', reviews: '2', nextMeeting: '3:30 PM', waiting: '3', usage: '41%', from: '1:00 PM' }); assert.deepEqual(faults(DAY), []); });
test('what is not known is left out, never a zero and never a question mark', () => {
  assert.deepEqual(numbers({}, NOW), {}); assert.deepEqual(says({}, { day: null, waiting: undefined, use: null }), {}); assert.deepEqual(says({}, { waiting: 0 }).waiting, '0');
  assert.deepEqual(says({}, { use: { percent: 41, until: NOW.getTime() - 1 } }).usage, undefined, 'its five hours are over'); assert.deepEqual(Object.keys(says({}, { at: NOW - 25 * 3_600_000 })), ['waiting', 'usage'], 'a day old');
});
test('the next meeting: the first still to come today, none left, or nothing', () => {
  const next = (meetings, x) => says({ meetings }, x).nextMeeting; assert.equal(next([on(9), on(14)]), 'none left'); assert.equal(next([]), 'none left'); assert.equal(next([on(9, 0, 6)]), 'none left'); assert.equal(next([on(16)], { at: NOW - 20 * 3_600_000 }), undefined, 'the list of yesterday'); assert.equal(next(['Lunch with Priya']), undefined);
  assert.equal(next(['9:00', '15:30']), '3:30 PM', 'a time alone is today'); assert.equal(next(['23:59'], { at: NOW - 20 * 3_600_000 }), undefined, 'and not the day after'); assert.equal(next(['25:00']), undefined); assert.doesNotMatch(readFileSync(join(REPO, 'examples/my-day.json'), 'utf8'), /20\d\d-/, 'the sample never grows old');
});
test('a wrong part is told and left out, and the others still count', () => {
  const bad = { ...DAY, openTasks: 'many', sprint: { day: 9, of: 8 }, hoursLeft: -1, note: 'x' }; assert.deepEqual(faults(bad).map(f => /"(\w+)"/.exec(f)[1]).sort(), ['hoursLeft', 'note', 'openTasks', 'sprint']);
  const v = says(bad); assert.deepEqual([v.openTasks, v.sprintDay, v.hoursLeft, v.reviews], [undefined, undefined, undefined, '2']); for (const d of [null, [], 7, 'x']) { assert.equal(faults(d).length, 1); assert.deepEqual(Object.keys(says({}, { day: d, waiting: undefined, use: null })).filter(k => k !== 'from'), []); }
});
test('no word of it gets onto the page, wherever it stands', () => {
  const NAME = 'Priya </script><b>Budget</b>', swap = x => Array.isArray(x) ? x.map(swap) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, swap(v)])) : NAME;
  for (const day of [swap(DAY), { ...DAY, title: NAME, sprint: { ...DAY.sprint, name: NAME } }, NAME, [NAME]]) assert.doesNotMatch(page(numbers({ day, at, use: { percent: NAME, until: NAME }, waiting: NAME }, NOW)), /Priya|Budget/);
});
test('the files: one that is missing or broken costs its own numbers only, and who waits comes from the session list', () => {
  const file = join(ROOT, 'my-day.json'), useFile = join(ROOT, 'use.json'), list = () => ({ fresh: true, sessions: [{ reg: { status: 'waiting' } }, { reg: { status: 'busy' } }] }), read = sessions => readNumbers({ file, useFile, sessions, now: NOW });
  assert.deepEqual(read(list), { waiting: '1' }); assert.deepEqual(read(() => ({ fresh: false, sessions: [] })), {}); assert.deepEqual(read(() => { throw new Error('x'); }), {});
  writeFileSync(file, '{"openTasks": 3,'); writeFileSync(useFile, JSON.stringify({ percent: 7, until: NOW.getTime() + 9 })); assert.deepEqual(read(), { usage: '7%' }); writeFileSync(file, JSON.stringify({ updated: on(8), openTasks: 3 })); assert.deepEqual(read(), { openTasks: '3', usage: '7%', from: '8:00 AM' });
});
test('the sample is right, says the check, and so does the schema about its parts', () => {
  const check = (...a) => spawnSync(process.execPath, [join(REPO, 'scripts/my-day.mjs'), ...a], { encoding: 'utf8', env: { ...process.env, HOME: ROOT } }); const r = check(join(REPO, 'examples/my-day.json')); assert.equal(r.status, 0, r.stdout + r.stderr);
  const bad = join(ROOT, 'bad.json'); writeFileSync(bad, '{"openTasks":"x"}'); assert.notEqual(check(bad).status, 0);
  const parts = Object.keys(JSON.parse(readFileSync(join(REPO, 'my-day.schema.json'), 'utf8')).properties); for (const k of parts) if (k !== '$schema') assert.ok(!faults({ [k]: null }).length, k); for (const k of [...Object.keys(DAY), 'updated']) assert.ok(parts.includes(k), k);
});
test('the status line writes how much of the plan is used, and a line of its own', () => {
  const home = mkdtempSync(join(ROOT, 'use ')), run = input => spawnSync(process.execPath, [join(REPO, 'scripts/claude-use.mjs')], { input, encoding: 'utf8', env: { ...process.env, HOME: home, TALK_IT_DONE_STATE: join(home, 'state') } }), file = join(home, 'state/claude-use.json');
  const until = Math.floor(Date.now() / 1000) + 3600; assert.equal(run(JSON.stringify({ rate_limits: { five_hour: { used_percentage: 41.4, resets_at: until } }, session_id: 'SECRET' })).status, 0); const v = JSON.parse(readFileSync(file, 'utf8')); assert.equal(v.percent, 41.4); assert.equal(v.until, until * 1000); assert.doesNotMatch(readFileSync(file, 'utf8'), /SECRET/);
  for (const bad of ['', '{', 'null', '{}']) assert.equal(run(bad).status, 0, 'a status line must never fail'); assert.equal(JSON.parse(readFileSync(file, 'utf8')).percent, 41.4);
});
