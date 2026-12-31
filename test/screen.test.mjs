// The screen program with made-up numbers and a pretend Kiosk Satellite on 127.0.0.1. Nothing here reads the real files.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createScreen, page, taps } from '../service/src/screen.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-screen-'));
after(() => rmSync(ROOT, { recursive: true, force: true }));
const MIN = 60_000, NOW = new Date(2026, 11, 29, 14, 0);          // a Tuesday
const GOOD = { sprintDay: '6 of 8', hoursLeft: '12.5', openTasks: '3', myPrs: '4', reviews: '2', nextMeeting: '3:30 PM', waiting: '3', usage: '41%', from: '8:00 AM' };

// The pretend app. `reply` may answer a request itself; what it leaves alone gets the usual answer.
async function app(reply = () => {}) {
  const got = []; let n = 0;
  const server = createServer((req, res) => {
    let body = ''; req.on('data', c => body += c).on('end', () => {
      const r = { path: req.url.split('?')[0].split('/').at(-1), url: req.url, auth: req.headers.authorization, method: req.method, body }; got.push(r);
      const [status, answer, headers] = reply(r) || [200, r.path === 'login' ? { token: `token-${++n}` } : { ok: true, data: 'true' }];
      res.writeHead(status, headers).end(JSON.stringify(answer));
    });
  });
  const listen = port => new Promise(r => server.listen(port, '127.0.0.1', r)), close = () => { server.closeAllConnections(); return new Promise(r => server.close(r)); };
  await listen(0); after(close);
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, got, paths: () => got.splice(0).map(r => r.path).join(' '), close, open: () => listen(port) };
}
const PASSWORD = 'made-up-password';
let choices = 0;
async function setup(reply, dir = join(ROOT, 'none'), filmDir = join(ROOT, 'none'), choice = join(ROOT, `choice${++choices}.json`), agents, coated = join(ROOT, `cow${choices}.json`)) {
  let t = NOW.getTime();
  const a = await app(reply), logs = [];
  const screen = createScreen({ config: { url: a.url, password: PASSWORD, everyMinutes: 5 }, dir, filmDir, choice, coated, agents, patience: 600, now: () => t, log: m => logs.push(m) });
  return { ...a, logs, screen, choice, coated, wait: screen.wait, talk: screen.talk, send: (more = {}) => screen.send({ ...GOOD, ...more }), later: m => { t += m * MIN; } };
}

test('one sign-in, then the page and the order to load it', async () => {
  const s = await setup();
  assert.equal(await s.send(), true);
  const [login, upload, load] = s.got;
  assert.deepEqual([login.method, login.url, login.body, login.auth], ['POST', '/api/login', JSON.stringify({ password: PASSWORD }), undefined]);
  assert.deepEqual([upload.method, upload.url, upload.auth, upload.body], ['POST', '/api/files/upload?root=app&path=talk-it-done.html', 'Bearer token-1', page({ ...GOOD, at: '2:00 PM', offset: -NOW.getTimezoneOffset() })]);
  assert.deepEqual([load.method, load.url, JSON.parse(load.body)], ['POST', '/api/commands/loadUrl', { url: 'file:///storage/emulated/0/Android/data/me.jxl.kiosk_satellite/files/talk-it-done.html' }]);
  assert.deepEqual(s.logs, ['the screen has the numbers']);
});
test('after that only the numbers go over; the page itself again when it is gone, and once a day', async () => {
  let there = true; const s = await setup(r => r.path === 'evalJs' && !there ? [200, { ok: true, data: 'false' }] : null); await s.send(); s.paths();
  s.later(5); assert.equal(await s.send({ openTasks: '2' }), true); const [r] = s.got.splice(0); assert.equal(r.path, 'evalJs');
  let got; new Function('mood', 'numbers', JSON.parse(r.body).code.replace(/^/, 'return '))(() => {}, v => { got = v; }); assert.equal(got.openTasks, '2'); assert.equal(got.at, '2:05 PM');
  there = false; s.later(5); await s.send(); assert.equal(s.paths(), 'evalJs upload loadUrl'); there = true; s.later(5); await s.send(); assert.equal(s.paths(), 'evalJs');
  s.later(24 * 60); await s.send(); assert.equal(s.paths(), 'upload loadUrl'); assert.equal(s.logs.length, 1);
});
test('a send that fails halfway is made again, even with the old numbers', async () => {
  let broken = false; const s = await setup(r => broken && r.path === 'loadUrl' ? [200, { ok: false, error: 'no' }] : null);
  await s.send(); broken = true; s.later(25 * 60); assert.equal(await s.send({ openTasks: '2' }), false); s.paths();
  broken = false; await s.send(); assert.equal(s.paths(), 'upload loadUrl');
  assert.deepEqual(s.logs, ['the screen has the numbers', 'the screen refused the page (200)', 'the screen is back']);
});
test('a token that ran out: one more sign-in, and only one', async () => {
  let bad = 'token-1'; const s = await setup(r => r.auth && (bad === 'all' || r.auth.endsWith(bad)) ? [401, {}] : null);
  assert.equal(await s.send(), true); assert.equal(s.paths(), 'login upload login upload loadUrl');
  bad = 'all'; assert.equal(await s.send({ myPrs: '5' }), false); assert.equal(s.paths(), 'evalJs login evalJs');
});
test('"too many attempts" and a refused password: six minutes of silence', async () => {
  for (const no of [[429, {}], [400, { error: 'Too many attempts' }], [401, { error: 'wrong password' }]]) {
    let locked = true; const s = await setup(r => locked && r.path === 'login' ? no : null);
    assert.equal(await s.send(), false); assert.equal(s.paths(), 'login'); assert.equal(s.wait(), 6 * MIN);
    s.later(5.9); assert.equal(await s.send(), false); assert.equal(s.paths(), '');
    s.later(0.1); await s.send(); assert.equal(s.paths(), 'login'); assert.equal(s.logs.length, 1);
    locked = false; s.later(6); assert.equal(await s.send(), true); assert.equal(s.wait(), 5 * MIN); assert.equal(s.logs.at(-1), 'the screen is back');
  }
});
const run = (body, more = {}) => { const calls = []; const f = n => (...a) => { calls.push([n, ...a]); return true; }; new Function('mood', 'numbers', 'say', 'confirm', `return ${JSON.parse(body).code}`)(f('mood'), f('numbers'), f('say'), f('confirm')); return calls; };
test('an answer goes over as text, and stays long enough to read', async () => {
  const s = await setup(); await s.send(); s.paths();
  const text = 'It said "done" </script><b>x</b> \\ \u2028 ok. '.repeat(6); assert.equal(await s.talk({ you: "what's up", text }), true);
  const [r] = s.got.splice(0); assert.equal(r.url, '/api/commands/evalJs'); assert.deepEqual(run(r.body), [['confirm', null], ['say', "what's up", text.replaceAll('\u2028', ' '), Math.round(8 + text.length / 12)]]);
  assert.equal(s.screen.busy(), true); s.later(1); assert.equal(s.screen.busy(), false); assert.equal(await s.talk({ text: '' }), false);
  assert.ok(!s.logs.join().includes('done'), 'the log holds no words');
});
test('a question that waits for their yes stands there until the user answers, and Rachel follows what the Echo does', async () => {
  const s = await setup(); await s.talk({ text: 'Website. Delete the three branches?', check: 'q7' }); assert.deepEqual(run(s.got.at(-1).body), [['confirm', 'Website. Delete the three branches?', 'q7']]);
  s.later(4); assert.equal(s.screen.busy(), true); assert.equal(await s.talk({ you: null, text: null, check: null }), true); assert.deepEqual(run(s.got.at(-1).body), [['confirm', null]]); assert.equal(s.screen.busy(), false);
  await s.screen.mood({ mood: 'listening' }); assert.deepEqual(run(s.got.at(-1).body), [['mood', 'listening', false]]); await s.screen.mood({ mood: 'thinking', aside: true }); assert.deepEqual(run(s.got.at(-1).body), [['mood', 'thinking', true]]);
});
// A Show with a page and a folder: what the PC sends is really run, against a page that only writes down what it was told
function kiosk(answer = () => {}) {
  const k = { files: new Map(), scenes: new Map(), cow: new Map(), told: [], film: 'gone', auto: false, page: 'home', taps: [], fed: undefined, rests: true, acts: false, file: '', assistant: '' };
  k.reply = r => {
    const own = answer(r, k); if (own) return own;
    const p = r.url.includes('?') ? new URL(r.url, 'http://x').searchParams.get('path') : r.body && r.path !== 'login' ? JSON.parse(r.body).path : '', files = p?.startsWith('scenes') ? k.scenes : p?.startsWith('cow') ? k.cow : k.files, name = p?.split('/')[1] || '';
    if (r.path === 'upload' && p === 'talk-it-done.html') k.file = /window\.assistant="(\w+)"/.exec(r.body)[1];
    if (r.path === 'loadUrl') { k.fed = undefined; k.assistant = k.file; k.film = 'gone'; k.page = 'home'; k.told.push(['page', k.file]); }
    if (r.path === 'upload' && name) { files.set(name, r.body.length); return [200, { ok: true, size: r.body.length }]; }
    if (r.path === 'fileList') return files.size ? [200, { ok: true, data: { entries: [{ name: 'old', dir: true, size: 0 }, ...[...files].map(([name, size]) => ({ name, dir: false, size, modified: 1 }))] } }] : [409, { ok: false, error: 'no such folder' }];
    if (r.path === 'fileDelete') { files.delete(name); return [200, { ok: true }]; }
    if (r.path !== 'evalJs') return null;
    const f = n => (...a) => { k.told.push([n, ...a]); return true; }, v = { state: () => k.film, querySelector: () => ({ getAttribute: () => k.src, currentTime: 42 }), cmd: (what, n) => { k.told.push(['cmd', what, n]); if (what === 'stop') k.film = 'gone'; } };
    const poll = () => { const t = k.taps; k.taps = []; return JSON.stringify({ taps: t, film: k.film, auto: k.auto, page: k.page, rests: k.rests, acts: k.acts }); };
    const playVideo = (id, auto) => { k.told.push(['playVideo', id, auto]); k.film = 'on'; k.src = `videos/${id}.mp4`; k.auto = auto; return true; };
    const out = new Function('window', 'document', 'mood', 'numbers', 'say', 'confirm', 'videos', 'sessions', 'openPage', 'scene', 'films', 'loops', 'turns', 'playVideo', 'poll', 'agents', 'cow', `return ${JSON.parse(r.body).code}`)(
      k, { getElementById: () => k.film === 'gone' ? null : v }, f('mood'), f('numbers'), f('say'), f('confirm'), f('videos'), f('sessions'), f('openPage'), f('scene'), f('films'), f('loops'), f('turns'), playVideo, poll, f('agents'), f('cow'));
    return [200, { ok: true, data: String(out) }];
  };
  k.of = name => k.told.filter(t => t[0] === name);
  return k;
}
let shelves = 0;
function shelfWith(ids, dir = join(ROOT, `shelf${++shelves}`)) {
  mkdirSync(dir, { recursive: true });
  for (const id of ids) { writeFileSync(join(dir, `${id}.mp4`), `film ${id}`); writeFileSync(join(dir, `${id}.jpg`), `picture ${id}`); }
  writeFileSync(join(dir, 'list.json'), JSON.stringify(ids.map((id, i) => ({ id, name: "What's new", part: 'Night', day: '2026-12-29', at: new Date(2026, 11, 29, 20 - i, 3).getTime(), seconds: 186, from: `/mnt/c/Priya/${id}.mp4 1 1` }))));
  return dir;
}
// The smallest thing that says how long it is: moov with mvhd, and some bytes after it
function film(seconds, more = 10) {
  const b = Buffer.alloc(116 + 8 + more); b.writeUInt32BE(116, 0); b.write('moov', 4); b.writeUInt32BE(108, 8); b.write('mvhd', 12); b.writeUInt32BE(1000, 28); b.writeUInt32BE(seconds * 1000, 32); b.writeUInt32BE(8 + more, 116); b.write('mdat', 120); return b;
}
function filmsWith(names, dir = join(ROOT, `films${++shelves}`)) { mkdirSync(dir, { recursive: true }); for (const n of names) writeFileSync(join(dir, `${n}.mp4`), film(1)); return dir; }
const uploads = got => got.filter(r => r.path === 'upload').map(r => r.url.split('path=')[1]);
test('the shelf goes over once, newest first, and what the PC no longer has is deleted', async () => {
  const k = kiosk(), s = await setup(k.reply, shelfWith(['new', 'old'])); k.files.set('gone.mp4', 3).set('gone.jpg', 3);
  assert.equal(s.screen.owed(), true); assert.equal(await s.screen.stock(), true); assert.equal(s.screen.owed(), false);
  assert.deepEqual(uploads(s.got), ['videos/new.jpg', 'videos/new.mp4', 'videos/old.jpg', 'videos/old.mp4']); assert.deepEqual([...k.files.keys()].sort(), ['new.jpg', 'new.mp4', 'old.jpg', 'old.mp4']);
  assert.deepEqual(k.of('videos').map(([, l]) => l.map(v => v.id)), [[], ['new'], ['new', 'old']]);
  assert.deepEqual(k.of('videos').at(-1)[1][0], { id: 'new', name: "What's new", part: 'Night', day: '2026-12-29', time: '8:03 PM', seconds: 186 }, 'no path, nothing else from the file');
  s.got.splice(0); assert.equal(await s.screen.stock(), true); assert.equal(s.paths(), 'fileList evalJs'); assert.deepEqual(s.logs, []);
});
test('a shelf that got lost on the PC empties nothing, and nothing goes over while the user reads or watches', async () => {
  const k = kiosk(), s = await setup(k.reply); k.files.set('a.mp4', 3); assert.equal(await s.screen.stock(), true); assert.equal(k.files.size, 1);
  await s.talk({ text: 'It is done.' }); s.paths(); assert.equal(await s.screen.stock(), false); assert.equal(s.paths(), '');
  s.later(1); k.fed = 1; k.film = 'paused'; await s.screen.poll(); s.paths(); assert.equal(await s.screen.stock(), false); assert.equal(s.paths(), '');
  let u; const k2 = kiosk(r => { if (r.path === 'upload' && r.url.includes('new.mp4')) u = t.talk({ text: 'Hello.' }); }), t = await setup(k2.reply, shelfWith(['new', 'old']));
  await t.screen.stock(); await u; assert.deepEqual(uploads(t.got), ['videos/new.jpg', 'videos/new.mp4']); assert.equal(t.screen.owed(), true, 'the rest follows later');
});
test('an upload that broke off does not count as there, and is made again', async () => {
  let cut = true; const k = kiosk((r, k) => { if (cut && r.path === 'upload' && r.url.endsWith('new.mp4')) { k.files.set('new.mp4', 2); return [200, { ok: true, size: 2 }]; } }), s = await setup(k.reply, shelfWith(['new']));
  assert.equal(await s.screen.stock(), false); assert.equal(s.screen.owed(), true); assert.deepEqual(k.of('videos').at(-1)[1], []); assert.deepEqual(s.logs, ['a video is not over: a video did not get over whole (200)']);
  cut = false; s.got.splice(0); assert.equal(await s.screen.stock(), true); assert.deepEqual(uploads(s.got), ['videos/new.mp4'], 'the picture was there already'); assert.equal(k.of('videos').at(-1)[1].length, 1);
});
test('the films of her scenes go over like the videos: the page hears which are there, a changed one replaces the old, and what is gone here goes there', async () => {
  const dir = filmsWith(['king', 'read']), k = kiosk(), s = await setup(k.reply, shelfWith(['new']), dir); k.scenes.set('old.mp4', 3); writeFileSync(join(dir, 'or.mp4'), film(1).subarray(0, 120)); writeFileSync(join(dir, 'nobody.mp4'), film(1));
  assert.equal(await s.screen.stock(), true); assert.deepEqual(uploads(s.got), ['videos/new.jpg', 'videos/new.mp4', 'scenes/king.mp4', 'scenes/read.mp4'], 'no half one, and none without a name in the table'); assert.deepEqual([...k.scenes.keys()], ['king.mp4', 'read.mp4']);
  assert.deepEqual(k.of('films').map(([, l]) => l.map(f => f.name)), [[], [], ['king'], ['king', 'read']]); assert.deepEqual(k.of('films').at(-1)[1], [{ name: 'king', rank: 3, seconds: 1 }, { name: 'read', seconds: 1 }]); assert.deepEqual(['king', 'read', 'or', 'hello'].map(s.screen.sceneMs), [2000, 2000, 0, 0]);
  k.fed = undefined; await s.screen.poll(); assert.equal(k.of('films').at(-1)[1].length, 2, 'a page that was just loaded hears it too');
  writeFileSync(join(dir, 'king.mp4'), film(2, 20)); rmSync(join(dir, 'read.mp4')); k.told = []; s.got.splice(0); assert.equal(await s.screen.stock(), true); assert.deepEqual(uploads(s.got), ['scenes/king.mp4']); assert.deepEqual(k.of('films').map(([, l]) => l), [[], [{ name: 'king', rank: 3, seconds: 2 }]], 'not played while it is on its way'); assert.deepEqual([...k.scenes.keys()], ['king.mp4']);
  rmSync(dir, { recursive: true }); assert.equal(await s.screen.stock(), true); assert.equal(k.scenes.size, 1, 'an empty folder deletes nothing'); assert.deepEqual(s.logs, []);
});
test('what can come by: the quiet films that are over, on her page only, and only when the page says that it rests', async () => {
  const dir = filmsWith(['king', 'read', 'market', 'stars']), k = kiosk(), s = await setup(k.reply, undefined, dir); assert.deepEqual([s.screen.passing(), s.screen.rests()], [[], false], 'nothing is over yet, nothing was asked'); await s.send(); await s.screen.stock();
  assert.deepEqual(s.screen.passing(), ['read', 'market', 'stars']); assert.deepEqual(k.of('films').at(-1)[1].map(f => f.mood), [undefined, undefined, 'day', 'night']);
  for (const [rests, is] of [[true, true], [false, false], [undefined, false]]) { k.rests = rests; await s.screen.poll(); assert.equal(s.screen.rests(), is); }
  k.rests = true; await s.screen.poll(); k.film = 'on'; await s.screen.poll(); assert.equal(s.screen.rests(), false, 'a video is open'); k.film = 'gone'; await s.screen.poll(); assert.equal(s.screen.rests(), true); await s.close(); await s.screen.poll(); assert.equal(s.screen.rests(), false, 'no answer is no rest');
  const choice = join(ROOT, 'line.json'); writeFileSync(choice, '{"id":"line"}'); const other = await setup(kiosk().reply, undefined, dir, choice); await other.send(); await other.screen.stock(); assert.deepEqual(other.screen.passing(), [], 'Line Rachel has her own stories');
});
const LIT = c => ['day', 'evening', 'night'].map(l => l + c), withCows = names => { const dir = filmsWith(['king', 'flick']); filmsWith(names, join(dir, 'cow')); return dir; };
test('the cows of Just Rachel: her loops and plays go over beside her films, the colour that is seen first, and her page hears only of that colour', async () => {
  const dir = withCows([...LIT('ginger'), 'scratchdayginger', ...LIT('black'), 'fringenightblack', 'flickblack', 'nobody']), k = kiosk(), s = await setup(k.reply, undefined, dir); await s.send(); assert.equal(await s.screen.stock(), true);
  assert.deepEqual(uploads(s.got).slice(1), [...LIT('ginger'), 'scratchdayginger', ...LIT('black'), 'fringenightblack', 'flickblack'].map(n => `cow/${n}.mp4`).concat('scenes/king.mp4', 'scenes/flick.mp4')); assert.deepEqual(k.of('loops').at(-1)[1].map(f => f.name), [...LIT('ginger'), 'scratchdayginger']);
  assert.deepEqual(k.of('cow').at(-1)[1], { pick: 'ginger', want: 'ginger', coat: 'ginger' }); assert.deepEqual(k.of('films').at(-1)[1].find(f => f.name === 'flick'), { name: 'flick', mood: 'day', seconds: 1 });
  await s.screen.poll(); k.taps = [{ do: 'cow', n: 'black', age: 100 }]; assert.deepEqual((await s.screen.poll()).taps, [], 'it stays here'); await s.screen.poll(); assert.deepEqual(JSON.parse(readFileSync(s.coated, 'utf8')), { coat: 'black' });
  assert.deepEqual([k.of('cow').at(-1)[1], k.of('loops').at(-1)[1].map(f => f.name), k.of('films').at(-1)[1].find(f => f.name === 'flick').src], [{ pick: 'black', want: 'black', coat: 'black' }, [...LIT('black'), 'fringenightblack'], 'cow/flickblack.mp4']); assert.deepEqual(s.screen.passing(), ['flick']);
  const again = createScreen({ config: { url: s.url, password: PASSWORD, everyMinutes: 5 }, dir, filmDir: dir, choice: s.choice, coated: s.coated, now: () => NOW.getTime(), log: () => {} }); k.fed = undefined; await again.stock(); assert.equal(k.of('cow').at(-1)[1].coat, 'black', 'kept over a restart');
});
test('the colour: ginger stands in until all three loops of another one are over, a tap that is too old or odd changes nothing, and "every day" changes at midnight', async () => {
  const dir = withCows([...LIT('ginger'), ...LIT('cream').slice(1)]), k = kiosk(), s = await setup(k.reply, undefined, dir), tap = async (n, age = 100) => { k.taps = [{ do: 'cow', n, age }]; await s.screen.poll(); await s.screen.poll(); return k.of('cow').at(-1)[1]; }; await s.send(); await s.screen.stock(); await s.screen.poll();
  assert.deepEqual(await tap('cream'), { pick: 'cream', want: 'cream', coat: 'ginger' }); assert.deepEqual(k.of('loops').at(-1)[1].map(f => f.name), LIT('ginger')); assert.equal((await tap('pink')).pick, 'cream'); assert.equal((await tap('../x')).pick, 'cream'); assert.equal((await tap('black', 13_000)).pick, 'cream');
  filmsWith([...LIT('cream'), ...LIT('black')], join(dir, 'cow')); await s.screen.stock(); assert.equal(k.of('cow').at(-1)[1].coat, 'cream', 'its last one came');
  const days = [(await tap('daily')).want]; for (let i = 0; i < 3; i++) { s.later(24 * 60); await s.send(); await s.screen.poll(); await s.screen.poll(); days.push(k.of('cow').at(-1)[1].want); } assert.equal(new Set(days.slice(0, 3)).size, 3, days.join()); assert.equal(days[3], days[0]);
});
test('the cows: with scenes off only the loops, and another assistant hears nothing of them and keeps no tap', async () => {
  const dir = withCows([...LIT('ginger'), 'birddayginger']), k = kiosk(), a = await app(k.reply), choice = join(ROOT, 'cowchoice.json'), coated = join(ROOT, 'cowother.json'), make = scenes => createScreen({ config: { url: a.url, password: PASSWORD, everyMinutes: 5, scenes }, dir, filmDir: dir, choice, coated, now: () => NOW.getTime(), log: () => {} });
  await make(false).stock(); assert.deepEqual([...k.cow.keys()], LIT('ginger').map(n => `${n}.mp4`)); assert.ok(k.of('films').every(l => !l[1].length)); assert.deepEqual(k.of('loops').at(-1)[1].length, 3);
  writeFileSync(choice, '{"id":"line"}'); k.told = []; k.fed = undefined; const t = make(true); await t.stock(); assert.equal(k.cow.size, 4, 'they are there when she comes back'); assert.equal(k.of('cow').length, 0); k.taps = [{ do: 'cow', n: 'black', age: 1 }]; await t.poll(); await t.poll(); assert.equal(existsSync(coated), false);
});
test('no film goes over while something is spoken, and one that broke off is not played', async () => {
  let cut = true, u; const k = kiosk((r, k) => { if (cut && r.path === 'upload' && r.url.includes('scenes/king')) { k.scenes.set('king.mp4', 2); return [200, { ok: true, size: 2 }]; } if (r.path === 'upload' && r.url.includes('scenes/or')) u ||= s.talk({ text: 'Hello.' }); }), s = await setup(k.reply, undefined, filmsWith(['king', 'or', 'read']));
  assert.equal(await s.screen.stock(), false); await u; assert.deepEqual(uploads(s.got), ['scenes/king.mp4', 'scenes/or.mp4']); assert.deepEqual(k.of('films').at(-1)[1].map(f => f.name), ['or']); assert.deepEqual(s.logs, ['a scene is not over: a scene did not get over whole (200)']);
  s.got.splice(0); assert.equal(await s.screen.stock(), false); assert.deepEqual(uploads(s.got), []); cut = false; s.later(1); assert.equal(await s.screen.stock(), true); assert.deepEqual(uploads(s.got), ['scenes/king.mp4', 'scenes/read.mp4']);
});
test('a video: open and steered on the Show, and no page over it', async () => {
  const k = kiosk(), s = await setup(k.reply, shelfWith(['new'])); await s.send(); await s.screen.prepare('new'); await s.screen.play('new', true); assert.deepEqual(k.of('playVideo'), [['playVideo', 'new', true]]);
  assert.equal(s.screen.film(), 'on'); assert.equal(s.screen.busy(), true); s.paths(); s.later(25 * 60); assert.equal(await s.send({ myPrs: '9' }), true); assert.equal(s.paths(), '');
  await s.talk({ text: 'It is done.' }); assert.equal(k.of('say').length, 1, 'answers are shown too'); await s.screen.steer('back', 30); assert.deepEqual(k.told.at(-1), ['cmd', 'back', 30]); s.paths(); await s.screen.steer('explode'); assert.equal(s.paths(), '');
  await s.close(); assert.equal(await s.screen.poll(), null); assert.equal(s.screen.film(), 'on', 'one missed answer'); for (let i = 0; i < 4; i++) await s.screen.poll(); assert.equal(s.screen.film(), 'gone');
  await s.open(); await s.screen.poll(); assert.equal(s.screen.film(), 'on'); await s.screen.steer('stop'); assert.equal(s.screen.film(), 'gone');
  await assert.rejects(s.screen.prepare('../state'), /not on the shelf/); await s.screen.openPage('past'); assert.deepEqual(k.told.at(-1), ['openPage', 'past']);
});
test('the daily page load waits while the user is on another page', async () => {
  const k = kiosk(), s = await setup(k.reply); await s.send(); k.page = 'videos'; await s.screen.poll(); s.paths(); s.later(25 * 60); await s.send(); assert.equal(s.paths(), 'evalJs');
  k.page = 'home'; k.rests = false; await s.screen.poll(); s.paths(); await s.send(); assert.equal(s.paths(), 'evalJs', 'their finger was there, or Settings are open'); k.rests = true; await s.screen.poll(); s.paths(); await s.send(); assert.equal(s.paths(), 'upload loadUrl');
});
test('taps: only what has the right shape goes on, and nothing beside it', () => {
  const id = '0b9a7c1e-1111-4222-8333-444455556666', good = { do: 'yes', id, n: 'q7', age: 12 };
  assert.deepEqual(taps([{ ...good, more: 'x' }, { do: 'look', age: 0 }]), [good, { do: 'look', id: undefined, n: undefined, age: 0 }]);
  for (const bad of [null, 'x', {}, { ...good, do: 'Yes' }, { ...good, do: 'rm -rf' }, { ...good, id: '../x' }, { ...good, id: 7 }, { ...good, n: {} }, { ...good, n: 'x'.repeat(101) }, { ...good, age: '1' }, { ...good, age: -1 }, { do: 'yes', id }]) assert.deepEqual(taps([bad]), []);
  assert.equal(taps(Array(30).fill(good)).length, 10); assert.deepEqual(taps({ length: 3 }), []);
});
test('the board goes over when it changed and after a page load, and is not in the log', async () => {
  const k = kiosk(), s = await setup(k.reply), b = { voice: true, sessions: [{ name: 'Priya </script>' }], closed: null }; await s.send(); await s.screen.poll();
  await s.screen.sessions({ at: 1, ...b }); await s.screen.sessions({ at: 2, ...b }); assert.deepEqual(k.of('sessions'), [['sessions', b]]);
  await s.screen.sessions({ at: 3, ...b, voice: false }); assert.equal(k.of('sessions').length, 2); await s.screen.poll(); assert.equal(k.of('sessions').length, 2);
  k.fed = undefined; await s.screen.poll(); assert.deepEqual(k.of('sessions').slice(2), [['sessions', { ...b, voice: false }]]); assert.equal(s.screen.owed(), true, 'and the shelf is looked at again');
  await s.close(); await s.screen.sessions({ at: 4, ...b }); await s.open(); await s.screen.sessions({ at: 5, ...b }); assert.equal(k.of('sessions').length, 4, 'one that did not get over is sent again');
  assert.doesNotMatch(s.logs.join(), /Priya/);
});
test('nothing at all is asked while the sign-in is left alone, and two callers sign in once', async () => {
  let no = true; const k = kiosk(r => no && r.path === 'login' ? [401, {}] : null), s = await setup(k.reply, shelfWith(['new']));
  await Promise.all([s.screen.poll(), s.screen.poll()]); assert.equal(s.paths(), 'login');
  assert.equal(await s.screen.poll(), null); await s.screen.stock(); await s.screen.sessions({ voice: true }); await s.screen.mood({ mood: 'listening' }); assert.equal(s.paths(), '');
  no = false; s.later(6); assert.ok(await s.screen.poll()); assert.equal(s.got[0].path, 'login');
});

// The program with a voice that is on or off
async function program(voice, ids = ['new'], scenes = false, films = [], env = {}, who) {
  const k = kiosk(), b = await box({ reply: k.reply, scenes }), S = join(b.dir, 'desk'), at = n => join(S, 'screen', n); shelfWith(ids, at('videos')); if (who) writeFileSync(join(S, 'assistant.json'), JSON.stringify({ id: who })); const filmed = filmsWith(films);
  const speak = on => writeFileSync(join(S, 'status.json'), JSON.stringify({ at: Date.now(), voice: on, quiet: false, homeAssistant: true })); speak(voice); let out = '';
  const p = spawn(process.execPath, [resolve(import.meta.dirname, '../service/src/screen.mjs')], { env: { ...process.env, TALK_IT_DONE_STATE: S, TALK_IT_DONE_FILMS: filmed, TALK_IT_DONE_SCREEN_CONFIG: join(b.dir, 'screen.json'), HOME: b.dir, TALK_IT_DONE_MY_DAY: join(b.dir, 'my-day.json'), ...env } }); after(() => p.kill());
  for (const o of [p.stdout, p.stderr]) o.on('data', d => { out += d; });
  const until = async ok => { for (let i = 0; i < 160 && !ok(); i++) await new Promise(r => setTimeout(r, 50)); return ok(); };
  const tell = (file, body) => { writeFileSync(at('t'), JSON.stringify({ at: Date.now(), ...body })); renameSync(at('t'), at(file)); };
  assert.ok(await until(() => k.fed && k.files.size === ids.length * 2 && k.scenes.size === films.length), 'the shelf is over');
  return { k, b, at, S, filmed, until, tell, speak, film: () => { try { return readFileSync(at('playing.json'), 'utf8'); } catch { return ''; } }, out: () => out };
}
test('the program: a new video plays while voice is on, stops when it goes off, and otherwise waits for the user', async () => {
  const on = await program(true); on.tell('video.json', { do: 'new', id: 'new' }); assert.ok(await on.until(() => on.film() === 'on')); assert.deepEqual(on.k.of('playVideo'), [['playVideo', 'new', true]]); assert.ok(!existsSync(on.at('video-new')));
  on.speak(false); assert.ok(await on.until(() => on.k.film === 'gone')); assert.deepEqual(on.k.of('cmd'), [['cmd', 'stop', 0]]); assert.ok(existsSync(on.at('playing.json')), 'it counts as playing for a while longer');
  const off = await program(false); off.tell('video.json', { do: 'new', id: 'new' }); assert.ok(await off.until(() => existsSync(off.at('video-new')))); assert.deepEqual(off.k.of('playVideo'), []);
  off.tell('video.json', { do: 'start', id: 'new' }); assert.ok(await off.until(() => off.film() === 'on')); assert.deepEqual(off.k.of('playVideo'), [['playVideo', 'new', false]]); assert.ok(!existsSync(off.at('video-new')));
  await new Promise(r => setTimeout(r, 1000)); assert.equal(off.k.film, 'on', 'one the user started themselves goes on without voice');
  off.tell('video.json', { do: 'ahead', seconds: 30 }); assert.ok(await off.until(() => off.k.of('cmd').length)); assert.deepEqual(off.k.of('cmd'), [['cmd', 'ahead', 30]]);
  off.tell('video.json', { do: 'stop' }); assert.ok(await off.until(() => !off.film())); off.tell('video.json', { do: 'start', id: 'nope' }); assert.ok(await off.until(() => off.out().includes('the video did not play: it is not on the shelf'))); assert.doesNotMatch(off.out(), /nope/);
});
test('the program: taps come out as one file each, playing.json follows the page, and the board is not in the log', async () => {
  const p = await program(true), id = '0b9a7c1e-1111-4222-8333-444455556666', files = () => readdirSync(p.at('')).filter(f => f.startsWith('tap-')); p.k.page = 'sessions';
  p.k.taps = [{ do: 'choose', id, age: 5 }, { do: 'BAD', age: 5 }]; assert.ok(await p.until(() => files().length === 1)); p.k.taps = [{ do: 'look', age: 1 }]; assert.ok(await p.until(() => files().length === 2)); p.k.taps = [{ do: 'BAD', age: 5 }];
  const got = files().map(f => JSON.parse(readFileSync(p.at(f), 'utf8'))); assert.deepEqual(got.map(g => g.taps).sort((a, b) => b[0].age - a[0].age), [[{ do: 'choose', id, age: 5 }], [{ do: 'look', age: 1 }]]); assert.ok(got.every(g => Date.now() - g.at < 10_000)); assert.equal(statSync(p.at(files()[0])).mode & 0o777, 0o600);
  p.k.film = 'on'; assert.ok(await p.until(() => p.film() === 'on')); p.k.film = 'held'; assert.ok(await p.until(() => p.film() === 'held')); const first = statSync(p.at('playing.json')).mtimeMs; assert.ok(await p.until(() => statSync(p.at('playing.json')).mtimeMs > first), 'touched while it is open');
  p.tell('sessions.json', { voice: true, sessions: [{ name: 'Priya' }], closed: null }); assert.ok(await p.until(() => p.k.of('sessions').length)); assert.ok(!existsSync(p.at('sessions.json'))); assert.doesNotMatch(p.out(), /Priya|0b9a7c1e|new/); assert.equal(files().length, 2);
});
test('the Show is away: said once, tried again every half minute, and said once when it is back', async () => {
  const s = await setup(); await s.close();
  for (let i = 0; i < 3; i++) { assert.equal(await s.send(), false); assert.equal(s.wait(), MIN / 2); s.later(0.5); }
  await s.open(); await s.send(); await s.send();
  assert.deepEqual(s.logs, ['the screen does not answer', 'the screen is back']);
});
test('the password follows no redirect, and neither it nor the token is in the log', async () => {
  const other = await app(), s = await setup(r => r.path === 'login' ? [307, {}, { location: `${other.url}/api/login` }] : null);
  assert.equal(await s.send(), false); assert.equal(other.got.length, 0);
  const t = await setup(r => r.path === 'login' ? null : [500, { error: `${r.auth} ${PASSWORD}` }]);
  await t.send(); assert.deepEqual([...s.logs, ...t.logs], ['the screen did not sign in (307)', 'the screen refused the page (500)']);
});

// The program itself, as systemd or a person starts it
let boxes = 0;
async function box({ config, mode = 0o600, reply, scenes } = {}) {
  const dir = join(ROOT, `box${++boxes}`), show = await app(reply);
  mkdirSync(dir); writeFileSync(join(dir, 'my-day.json'), JSON.stringify({ openTasks: 3, note: 'Priya' }));
  const file = join(dir, 'screen.json');
  if (config !== null) writeFileSync(file, config ?? JSON.stringify({ url: show.url, password: PASSWORD, scenes, }), { mode });
  const run = (...args) => new Promise(done => execFile(process.execPath, [resolve(import.meta.dirname, '../service/src/screen.mjs'), ...args],
    { timeout: 20_000, env: { ...process.env, TALK_IT_DONE_STATE: join(dir, 'desk'), TALK_IT_DONE_FILMS: join(ROOT, 'none'), TALK_IT_DONE_SCREEN_CONFIG: file, HOME: dir, TALK_IT_DONE_MY_DAY: join(dir, 'my-day.json') } }, (err, out, errors) => done({ code: err ? err.code : 0, out, errors })));
  return { dir, show, run };
}
test('--once sends once: exit code 0, or 1 when it failed', async () => {
  const b = await box(), good = await b.run('--once');
  assert.deepEqual(good, { code: 0, out: 'the screen has the numbers\n', errors: '' }); assert.equal(b.show.paths(), 'login upload loadUrl');
  await b.show.close(); assert.deepEqual(await b.run('--once'), { code: 1, out: 'the screen does not answer\n', errors: '' });
});
test('--preview writes the page, needs no config and sends nothing', async () => {
  const b = await box({ config: null }), f = join(b.dir, 'page.html');
  assert.equal((await b.run('--preview', f)).code, 0); assert.match(readFileSync(f, 'utf8'), /numbers\(\{[^\n]*"openTasks":"3"/); assert.doesNotMatch(readFileSync(f, 'utf8'), /Priya/); assert.equal(b.show.got.length, 0);
});
test('no config is fine, a bad one is not', async () => {
  const none = await (await box({ config: null })).run();
  assert.equal(none.code, 0); assert.match(none.out, /^the screen is not set up[^\n]*\n$/);
  for (const [b, says] of [[{ mode: 0o644 }, /chmod 600/], [{ config: `{ "password": ${PASSWORD} }` }, /not valid JSON/], [{ config: '{"url":"ftp://x"}' }, /url/], [{ config: '{"url":"http://127.0.0.1:1"}' }, /password/],
    [{ config: '{"url":"http://127.0.0.1:1","password":"p","everyMinutes":0}' }, /everyMinutes/]]) {
    const r = await (await box(b)).run('--once'); assert.equal(r.code, 78); assert.match(r.errors, says); assert.ok(!r.errors.includes(PASSWORD));
  }
  const b = await box(), r = await b.run('--preview'); assert.equal(r.code, 2); assert.equal(b.show.got.length, 0); assert.ok(!existsSync(join(b.dir, '--preview')));
});
test('Rachel\'s scenes: a new video starts after hers, not over an answer that came meanwhile, and not when the user said stop; none where they are switched off', async () => {
  const p = await program(true, ['new'], true, ['popcorn', 'king', 'hello']); p.tell('video.json', { do: 'new', id: 'new' }); assert.ok(await p.until(() => p.k.of('scene').length)); assert.deepEqual(p.k.of('scene'), [['scene', 'popcorn', false]]);
  p.tell('video.json', { do: 'stop' }); await new Promise(r => setTimeout(r, 3200)); assert.deepEqual(p.k.of('playVideo'), []);
  p.tell('act.json', { name: 'king' }); assert.ok(await p.until(() => p.k.of('scene').length === 2)); p.tell('act.json', { name: 'hello' }); p.tell('act.json', { name: '__proto__' }); await new Promise(r => setTimeout(r, 300)); assert.equal(p.k.of('scene').length, 2, 'the small ones at most once a minute');
  p.tell('act.json', { name: 'or' }); await new Promise(r => setTimeout(r, 300)); assert.equal(p.k.of('scene').length, 2, 'it has no film'); writeFileSync(join(p.filmed, 'or.mp4'), film(1)); assert.ok(await p.until(() => p.k.of('films').at(-1)[1].some(f => f.name === 'or')), 'a new film is seen without a restart'); p.tell('act.json', { name: 'or' }); assert.ok(await p.until(() => p.k.of('scene').length === 3));
  const off = await program(true, ['new'], false); writeFileSync(join(off.filmed, 'king.mp4'), film(1)); off.tell('act.json', { name: 'king' }); await new Promise(r => setTimeout(r, 400)); assert.deepEqual([off.k.of('scene'), off.k.scenes.size], [[], 0]);
});
test('a request right after a video counts: playing.json goes when the Show listens and nothing is open', async () => {
  const p = await program(true); p.k.film = 'on'; assert.ok(await p.until(() => p.film() === 'on')); p.k.film = 'gone'; await new Promise(r => setTimeout(r, 900)); assert.equal(p.film(), 'on', 'its last words may still come'); p.tell('mood.json', { mood: 'listening' }); assert.ok(await p.until(() => !p.film()));
});
test('one video the Show refuses does not hold up the others, and is told once; one that is there plays while another is on its way', async () => {
  const k = kiosk(r => r.path === 'upload' && r.url.includes('bad.mp4') ? [413, { ok: false }] : null), s = await setup(k.reply, shelfWith(['bad', 'one', 'two'])); await s.send(); await s.screen.poll();
  for (let i = 0; i < 3; i++) await s.screen.stock(); assert.ok(k.files.has('one.mp4') && k.files.has('two.mp4')); assert.equal(s.logs.filter(l => /not over/.test(l)).length, 1); assert.equal(s.screen.owed(), true);
});
// --- another assistant ---
const PICK = { do: 'assistant', n: 'line', age: 300 }, chose = f => { try { return JSON.parse(readFileSync(f, 'utf8')).id; } catch { return null; } };
test('the user picks another assistant: its page goes over at once and gets everything, the tap stays here, and the choice outlives a restart', async () => {
  const k = kiosk(), s = await setup(k.reply, shelfWith(['new']), filmsWith(['king'])), b = { voice: true, sessions: [{ name: 'Priya' }], closed: null }, turns = [{ n: 1, you: 'What is left?', state: 'work' }]; await s.send(); await s.screen.poll(); await s.screen.stock();
  await s.screen.sessions(b); await s.screen.turns({ at: 1, turns }); assert.deepEqual(k.of('turns'), [['turns', turns]]); assert.equal(s.screen.sceneMs('king'), 2000); s.got.splice(0); k.told = [];
  k.taps = [{ do: 'look', age: 1 }, PICK]; assert.deepEqual((await s.screen.poll()).taps.map(t => t.do), ['look']); await s.screen.changed();
  assert.match(s.paths(), /^evalJs upload evalJs loadUrl( evalJs)+$/); assert.deepEqual([k.assistant, s.screen.who(), chose(s.choice)], ['line', 'line', 'line']); assert.equal(k.fed, 1);
  assert.deepEqual(k.told.map(t => t[0]), ['page', 'videos', 'films', 'numbers', 'sessions', 'turns']); assert.deepEqual([k.of('videos')[0][1].length, k.of('films')[0][1].length, k.of('numbers')[0][1].usage, k.of('sessions')[0][1], k.of('turns')[0][1]], [1, 1, '41%', b, turns]);
  assert.equal(s.screen.sceneMs('king'), 5000); assert.equal(s.screen.sceneMs('go'), 0); k.taps = [{ ...PICK, n: 'line' }]; s.paths(); await s.screen.poll(); await s.screen.changed(); assert.equal(s.paths(), 'evalJs', 'she is there already');
  assert.deepEqual(s.logs, ['the screen has the numbers', 'another assistant is on the screen']); assert.doesNotMatch(s.logs.join(), /Priya/);
  const k2 = kiosk(), again = await setup(k2.reply, undefined, undefined, s.choice); await again.send(); assert.deepEqual([k2.assistant, again.screen.who()], ['line', 'line']);
  k2.taps = [{ ...PICK, n: 'rachel' }]; await again.screen.poll(); await again.screen.poll(); await again.screen.changed(); assert.deepEqual([k2.assistant, chose(s.choice)], ['rachel', 'rachel'], 'and back');
});
test('an assistant that does not exist, and a tap that is too old, change nothing', async () => {
  const k = kiosk(), s = await setup(k.reply); await s.send(); await s.screen.poll(); s.paths();
  for (const t of [{ ...PICK, n: 'nobody' }, { ...PICK, n: '__proto__' }, { ...PICK, n: 7 }, { ...PICK, n: undefined }, { ...PICK, age: 12_001 }]) { k.taps = [t]; assert.deepEqual((await s.screen.poll()).taps, []); await s.screen.changed(); }
  assert.equal(s.paths(), Array(5).fill('evalJs').join(' ')); assert.deepEqual([k.assistant, s.screen.who(), chose(s.choice)], ['rachel', 'rachel', null]); assert.equal(s.logs.filter(l => l === 'an assistant that does not exist was asked for').length, 4); assert.doesNotMatch(s.logs.join(), /nobody/);
});
test('a page that does not get over: the choice goes back, the user still has the old one, and the next numbers bring it whole again', async () => {
  let no = false; const k = kiosk(r => no && r.path === 'upload' ? [507, { ok: false }] : null), s = await setup(k.reply); await s.send(); await s.screen.poll(); no = true; k.told = [];
  k.taps = [PICK]; await s.screen.poll(); await s.screen.changed(); assert.deepEqual([k.assistant, s.screen.who(), chose(s.choice), k.of('page')], ['rachel', 'rachel', 'rachel', []]); assert.equal(s.logs.at(-1), 'the assistant was not changed: the screen refused the page (507)');
  no = false; s.paths(); assert.equal(await s.send(), true); assert.equal(s.paths(), 'upload loadUrl'); assert.equal(k.assistant, 'rachel'); await s.screen.poll(); k.taps = [PICK]; await s.screen.poll(); await s.screen.changed(); assert.equal(k.assistant, 'line', 'and the user can pick again');
});
test('a page that is over but does not come up: the old one is put back, with the words that stand there', async () => {
  const k = kiosk((r, k) => r.path === 'evalJs' && k.assistant === 'line' ? [500, {}] : null), s = await setup(k.reply); await s.send(); await s.screen.poll(); k.taps = [PICK]; await s.screen.poll(); await s.talk({ text: 'It is done.', seconds: 20 }); await s.screen.changed();
  assert.deepEqual(k.of('page').map(p => p[1]), ['rachel', 'line', 'rachel']); assert.deepEqual([s.screen.who(), chose(s.choice), k.fed], ['rachel', 'rachel', 1]); assert.equal(s.logs.at(-1), 'the assistant was not changed: its page did not come up'); assert.equal(k.told.findLast(t => t[0] === 'say')[2], 'It is done.');
});
test('a switch loses nothing: the words, the question, how she looks, the open video and the last taps come along', async () => {
  const pick = async (more, ...first) => { const k = kiosk(more), s = await setup(k.reply, shelfWith(['new'])); await s.send(); await s.screen.poll(); await s.screen.stock(); for (const f of first) await f(s, k); k.told = []; k.taps = [PICK, ...k.taps]; const p = await s.screen.poll(); await s.screen.changed(); return { k, s, p, told: k.told.filter(t => ['say', 'confirm', 'mood', 'playVideo', 'cmd'].includes(t[0])) }; };
  const words = s => s.talk({ you: 'And?', text: 'It is done.', seconds: 24 }), ask = s => s.talk({ text: 'Delete it?', check: 'q7' }), on = () => {};
  assert.deepEqual((await pick(on, words, s => s.later(1 / 6))).told, [['say', 'And?', 'It is done.', 20, 14]]); assert.deepEqual((await pick(on, words, s => s.later(1))).told, [], 'they are over');
  assert.deepEqual((await pick(on, words, (s, k) => { k.taps = [{ do: 'hush', age: 5 }]; })).told, [], 'the user took them away'); assert.deepEqual((await pick(on, ask, s => s.later(2))).told, [['confirm', 'Delete it?', 'q7']]);
  assert.deepEqual((await pick(on, ask, (s, k) => { k.taps = [{ do: 'yes', n: 'q7', age: 5 }]; })).told, [], 'the user answered it'); assert.deepEqual((await pick(on, ask, s => s.talk({ text: null, check: null }))).told, []);
  assert.deepEqual((await pick(on, s => s.screen.mood({ mood: 'thinking', aside: true }))).told, [['mood', 'thinking', true]]); assert.deepEqual((await pick(on, s => s.screen.mood({ mood: 'listening' }), s => s.later(3))).told, [], 'the page would have ended it itself'); assert.deepEqual((await pick(on, s => s.screen.mood({ mood: 'listening' }), s => s.screen.mood({ mood: 'resting' }))).told, []);
  const v = await pick(on, s => s.screen.play('new', true), s => s.screen.mood({ mood: 'listening' })); assert.deepEqual(v.told, [['playVideo', 'new', true], ['mood', 'listening', false]]); assert.deepEqual(v.k.videoAt, { 'videos/new.mp4': 42 }); assert.equal(v.s.screen.film(), 'on');
  assert.deepEqual((await pick(on, s => s.screen.play('new', false), (s, k) => { k.film = 'paused'; })).told, [['playVideo', 'new', false], ['cmd', 'pause', undefined]]);
  // while the page is on its way: a tap on the old one, and what the PC says meanwhile
  let s, said; const k = kiosk((r, k) => { if (k.assistant && r.path === 'upload' && r.url.endsWith('talk-it-done.html')) k.taps = [{ do: 'read', age: 40 }]; if (k.assistant && r.path === 'loadUrl') said = [s.talk({ text: 'Meanwhile.', seconds: 9 }), s.screen.act('king', false)]; });
  s = await setup(k.reply); await s.send(); await s.screen.poll(); k.told = []; k.taps = [PICK]; await s.screen.poll(); await s.screen.changed(); await Promise.all(said); assert.deepEqual((await s.screen.poll()).taps.map(t => t.do), ['read']); assert.equal(k.assistant, 'line');
  const names = k.told.map(t => t[0]); assert.ok(names.indexOf('page') < names.indexOf('say') && names.indexOf('page') < names.indexOf('scene'), 'nothing is said to the page that goes'); assert.equal(k.told.findLast(t => t[0] === 'say')[2], 'Meanwhile.');
});
test('the program: a pick comes out as no tap file, their last requests go to the page, and Line Rachel plays only what her line can draw', async () => {
  const p = await program(true, [], true, ['king', 'go'], {}, 'line'), files = () => readdirSync(p.at('')).filter(f => f.startsWith('tap-')); assert.equal(p.k.assistant, 'line');
  p.tell('act.json', { name: 'go' }); p.tell('act.json', { name: '__proto__' }); await new Promise(r => setTimeout(r, 300)); p.tell('act.json', { name: 'king' }); assert.ok(await p.until(() => p.k.of('scene').length)); assert.deepEqual(p.k.of('scene'), [['scene', 'king', false]]);
  p.tell('turns.json', { turns: [{ n: 1, you: 'Priya', state: 'done' }] }); assert.ok(await p.until(() => p.k.of('turns').length)); assert.ok(!existsSync(p.at('turns.json')));
  p.k.taps = [{ do: 'assistant', n: 'rachel', age: 5 }]; assert.ok(await p.until(() => p.k.assistant === 'rachel' && p.k.fed && p.k.of('turns').length > 1)); assert.deepEqual(files(), []); assert.equal(chose(join(p.S, 'assistant.json')), 'rachel'); assert.doesNotMatch(p.out(), /Priya/);
  p.tell('act.json', { name: 'go' }); assert.ok(await p.until(() => p.k.of('scene').length === 2), 'and her films are there at once');
});

test('the agents: once a minute only the two numbers, on their page everything at once and every ten seconds, and a new page hears it at once', async () => {
  let v = { agents: 3, sessions: 2, about: false, says: 'So many </script>.', list: [{ id: 's', state: 'works', agents: [{ id: 'a', task: 'Check the page' }] }] }, looks = 0; const { agents, sessions, about } = v, few = { agents, sessions, about };
  const k = kiosk(), s = await setup(k.reply, undefined, undefined, undefined, () => { looks++; if (v === 'broken') throw new Error('Check the page'); return v; }), of = () => k.of('agents').map(t => t[1]), poll = async () => { await s.screen.poll(); await new Promise(r => setTimeout(r, 30)); }; await s.send(); assert.equal(looks, 0);
  await poll(); assert.deepEqual(of(), [few]); s.later(.9); await poll(); assert.equal(looks, 1); s.later(.2); await poll(); assert.deepEqual(of(), [few, few]);
  k.page = 'agents'; await poll(); assert.deepEqual(of()[2], v); s.later(.1); await poll(); assert.equal(looks, 3); s.later(.1); await poll(); assert.equal(looks, 4); k.page = 'home'; await poll(); assert.equal(looks, 4); s.later(1); await poll(); assert.deepEqual(of()[4], few);
  k.fed = undefined; await poll(); assert.equal(looks, 6, 'a page that was just loaded'); k.page = 'agents'; v = null; await poll(); assert.equal(of()[6], null); v = 'broken'; s.later(.2); await poll(); assert.equal(of()[7], null); assert.doesNotMatch(s.logs.join(), /Check/);
  await s.close(); s.later(5); await poll(); assert.equal(looks, 8, 'nobody is asked while the Show is away');
});
