#!/usr/bin/env node
// Keeps the screen of an Echo Show (the app Kiosk Satellite) on the user's numbers, and shows what is spoken there while it can be read. It
// also puts videos there and plays them, hands over the board of sessions, brings back what is tapped, and puts the page of another assistant
// there when one is picked (assistants.mjs). The PC opens every connection. The numbers come without any name or title, and the log holds
// neither them nor the words nor the names: the screen hangs where anyone can read it. See docs/screen.md.
// With `browser` in the config the page is in a browser on this PC instead of on a Show: browser.mjs takes the calls that go to the app otherwise.
// Config: ~/.config/talk-it-done/screen.json (TALK_IT_DONE_SCREEN_CONFIG). --once sends one time, --preview FILE only writes the page.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, watch, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { createAgents } from './agents.mjs';
import { ASSISTANTS, CHOICE, COATED, COATS, choose, chosen, coatOf, known, pickCoat, picked } from './assistants.mjs';
import { createBrowser, homeFilms } from './browser.mjs';
import { seal } from './envelope.mjs';
import { linePage } from './line-page.mjs';
import { PAUSES } from './media.mjs';
import { createMoments, createPassing } from './moments.mjs';
import { clock, readNumbers } from './my-day.mjs';
import { ANSWERS, COW, LIGHTS, LINE, SCENES, cowFilms, films, lasts } from './scenes.mjs';
import { createSessions } from './sessions.mjs';
import { CONFIG as DESK, clockHour, readSettings } from './settings.mjs';
import { createTalking } from './talking.mjs';
import { CHANNEL, typingOf, wish } from './typing.mjs';
import { FILMS, SHELF, shelf } from './videos.mjs';

export const CONFIG = process.env.TALK_IT_DONE_SCREEN_CONFIG || join(homedir(), '.config/talk-it-done/screen.json');
const STATE = process.env.TALK_IT_DONE_STATE || join(homedir(), '.local/state/talk-it-done');
export const SCREEN_DIR = join(STATE, 'screen');
const at = name => join(SCREEN_DIR, name);
// Written by main.mjs (DO by play-on-show too) and taken away here: what is spoken, how she looks, the board of sessions, what to do with a video, a scene for Rachel, the user's last requests
export const SPOKEN = at('spoken.json'), MOOD = at('mood.json'), BOARD = at('sessions.json'), DO = at('video.json'), ACT = at('act.json'), TURNS = at('turns.json');
// Written here: a video is open, one waits for the user to ask for it, and what the user tapped (tap-<unique>.json, main.mjs takes them away)
export const PLAYING = at('playing.json'), NEW = at('video-new'), TAP = 'tap-';
const DAY = 86_400_000, HOUR = 3_600_000;
const HOLD = 6 * 60_000;                             // the app locks sign-in for 5 minutes after a few wrong tries
export const SHOWN = 'file:///storage/emulated/0/Android/data/me.jxl.kiosk_satellite/files/talk-it-done.html';   // where root=app ends up
// Whole or not at all, and only for the user. The half-made one has a name that nobody waits for
const whole = (path, text) => { const tmp = join(dirname(path), `.${basename(path)}.${process.pid}`); writeFileSync(tmp, text, { mode: 0o600 }); renameSync(tmp, path); };
const parse = t => { try { return JSON.parse(t); } catch { return null; } };    // JSON's own error message quotes the text

// --- the page: a whole one for each assistant. Just Rachel is show/show.html, with its pictures and the machine put in.
// Line Rachel comes from line-page.mjs ---
const SHOW = join(import.meta.dirname, 'show'), text = x => JSON.stringify(x).replace(/[\u2028\u2029]/g, ' ').replace(/</g, '\\u003c');
const inScript = file => readFileSync(join(SHOW, file), 'utf8').trim().replace(/<\/script/gi, '<\\/script');
const picture = f => `data:image/webp;base64,${readFileSync(join(SHOW, `${f}.webp`)).toString('base64')}`;
// The pages of the Show from left to right, as machine.js has them. A new one is a name more there, a section and a dot in show.html
const ORDER = JSON.parse(/\bPAGES=(\[[^\]]*\])/.exec(readFileSync(join(SHOW, 'machine.js'), 'utf8'))[1].replaceAll("'", '"'));
const showPage = (file, scenes) => readFileSync(join(SHOW, file), 'utf8').replace(/\{\{((?!assistants|wake|hours)[\w/-]+)\}\}/g, (_, f) => f === 'acts' && !scenes ? '' : f === 'machine' ? `${inScript('agents.js')}\n${inScript('machine.js')}\n${inScript('hold.js')}\n${inScript('pick.js')}` : ['player', 'acts', 'round', 'loops', 'herd', 'clock'].includes(f) ? inScript(`${f}.js`) : picture(f));
// Loaded once, with the first numbers in it. After that the PC only calls its functions, so nothing flashes. It says itself whose page it is
const own = readSettings(), word = w => w.replace(/(^|[ -])\p{L}/gu, l => l.toUpperCase());      // the wake word as it stands on the screen: letters only, see settings.mjs
// voice: false when nothing can hear, and then the page neither offers nor says it.
// typing: the page is in a browser and can be typed on. The field for it stands below the page, in show/typing.js. It has to know which session is open in full, and to open it again after a new
// start; and the page does not go home by itself while somebody types. Put in here, so that the page of a Show stays as it is. One that does not fit exactly once stops the build
// One that asks with choices is answered below the page, so it does not say that it needs the user at the PC
const ASKS = "s.quest&&s.quest.web&&s.quest.state==='open'", TYPE = {
  rachel: [['function state(s){return STATES', `function state(s){return ${ASKS}?['Asks you something','#ffb21a']:STATES`], ["back=setTimeout(function(){if($('v')||", "back=setTimeout(function(){if(window.typing||$('v')||"],
    ["window.openPage=function(p){", "window.oneOpen=function(id){if(id){if(!find(id))return'';if(settled!==SES)openPage('sessions');one=id;piece=0;drawOne()}return settled===SES&&!setOn?one:''};\nwindow.openPage=function(p){"]],
  line: [['(Object.hasOwn(WORD,s.state)?', `(${ASKS}?['Asks you something','Asks you']:Object.hasOwn(WORD,s.state)?`], ['function home_(){if(', 'function home_(){if(window.typing||'],
    ["window.openPage=p=>{", "window.oneOpen=id=>{if(id){if(!board||!board.sessions.some(s=>s.id===id))return'';if(at!==SES)openPage('sessions');one=id;more=false;piece=0;cameUp=now();change('sessions')}return at===SES&&over!=='settings'?one:''};\nwindow.openPage=p=>{"]],
};
const LOOKS = [['No voice yet, so you can only look', 'Below you can type or talk'], ['Working on what you said', 'Working on what you asked']];
export function typable(html, assistant) {
  for (const [a, b] of [...TYPE[assistant === 'line' ? 'line' : 'rachel'], ...LOOKS]) { if (html.split(a).length !== 2) throw new Error(`the page has changed: not exactly one "${a.slice(0, 40)}"`); html = html.replace(a, () => b); }
  return html;
}
// Every page in a browser, also one that cannot be typed on: "What did I miss?" and a notification open a session in full, and the first is asked for by the way of a tap
const OPEN = { rachel: ["window.openPage=function(p){", "window.showOne=function(id){if(!find(id))return false;if(settled!==SES)openPage('sessions');one=id;piece=0;drawOne();return true};window.tapped=function(w,n){push({do:w,n:n})};\nwindow.openPage=function(p){"],
  line: ["window.openPage=p=>{", "window.showOne=id=>{if(!board||!board.sessions.some(s=>s.id===id))return false;if(at!==SES)openPage('sessions');one=id;more=false;piece=0;cameUp=now();change('sessions');return true};window.tapped=(w,n)=>push({do:w,n});\nwindow.openPage=p=>{"] };
export const openable = (html, assistant) => { const [a, b] = OPEN[assistant === 'line' ? 'line' : 'rachel']; if (html.split(a).length !== 2) throw new Error(`the page has changed: not exactly one "${a}"`); return html.replace(a, () => b); };
export const page = (v, scenes = true, assistant = 'rachel', voice = true, typing = false, browser = false) => (h => browser ? openable(h, assistant) : h)((typing ? h => typable(h, assistant) : h => h)((assistant === 'line' ? linePage(scenes) : showPage(ASSISTANTS.find(a => a.id === assistant)?.page || 'show.html', scenes))))
  .replaceAll('{{voice}}', () => String(voice)).replaceAll('{{wake}}', () => word(own.wakeWord)).replaceAll('{{tap}}', () => PAUSES ? 'pause the video' : 'stop listening').replaceAll('{{hours}}', () => text([Math.floor(clockHour(own.hours.from)), Math.ceil(clockHour(own.hours.to))])).replaceAll('{{assistants}}', () => text({ now: assistant, all: ASSISTANTS.map(({ id, name }) => ({ id, name })) }))
  .replace(/<\/body>(?![^]*<\/body>)/, () => `<script>window.assistant=${text(assistant)};numbers(${text(v)})</script></body>`);

// What the user tapped, as the page tells it. The page is not trusted: only what has the right shape goes on, and nothing beside it
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const taps = list => (Array.isArray(list) ? list.slice(0, 10) : []).flatMap(t => {
  const id = t?.id ?? undefined, n = t?.n ?? undefined;
  const ok = typeof t?.do === 'string' && /^[a-z]{1,12}$/.test(t.do) && (id === undefined || typeof id === 'string' && UUID.test(id))
    && (n === undefined || Number.isFinite(n) || typeof n === 'string' && n.length <= 100) && Number.isFinite(t.age) && t.age >= 0;
  return ok ? [{ do: t.do, id, n, age: t.age }] : [];
});

// --- the screen ---
// Errors carry text written here and a status code, never the app's answer or fetch's message: those can hold the token or the address.
const AWAY = 'the screen does not answer';
const STEER = ['stop', 'pause', 'play', 'over', 'back', 'ahead'], FILM = ['on', 'paused', 'held'], PAGES = ORDER;
export function createScreen({ config, now = Date.now, log = console.log, dir = SHELF, filmDir = FILMS, choice = CHOICE, coated = COATED, patience = 10_000, agents = null, app = null, herd = cowFilms }) {
  const every = config.everyMinutes * 60_000;
  // app: takes the calls in place of the app on a Show, and needs no sign-in. herd: which films of the home with the cows there are
  let token = app ? 'none' : '', signing = null, loadedAt = 0, holdUntil = 0, talkUntil = 0, said = '';
  let film = 'gone', auto = false, starts = 0, missed = 0, where = '', stirs = false, still = false;              // the open video and the page the user looks at, as poll() last told
  // For a page that was just loaded, by this program or by the app: all it has to know. who: whose page is on the Show, late: the last taps of the page before it
  let who = chosen(choice), all = null, turnsNow = '', look = null, shown = null, late = [], gate = null, changing = null, paging = Promise.resolve();
  let agentsAt = -Infinity, agentsAll = false, agentsNow = false;      // when the page heard of the agents, whether it heard all of it, and whether that is on its way
  let worn = '';                                    // what Just Rachel's page knows of the colour of her cows
  let board = '', given = '', there = null, owed = true, line = Promise.resolve();  // there: the files on the Show, folder/name -> size
  const say = (key, text) => { if (key !== said) log(text); said = key; };       // once, not every five minutes
  const hold = why => { holdUntil = now() + HOLD; return new Error(`${why}, waiting 6 minutes`); };

  async function post(path, body, type = 'application/json', ms = 40_000) {
    if (app) return app(path, body, type, ms);
    let status, text;
    try {
      const r = await fetch(new URL(path, config.url), { method: 'POST', body, redirect: 'manual', signal: AbortSignal.timeout(ms),   // manual: the password follows no redirect
        headers: { 'content-type': type, ...(token ? { authorization: `Bearer ${token}` } : {}) } });
      status = r.status; text = await r.text();
    } catch { throw new Error(AWAY); }
    if (status === 429 || /too many attempts/i.test(text)) throw hold('the screen says too many attempts');
    return { status, body: parse(text) };
  }
  async function signIn() {
    token = '';
    const { status, body } = await post('/api/login', JSON.stringify({ password: config.password }));
    if (status === 401 || status === 403) throw hold('the screen refused the password');    // trying on would lock the sign-in
    if (status !== 200 || typeof body?.token !== 'string') throw new Error(`the screen did not sign in (${status})`);
    token = body.token;
  }
  async function ask(...step) {
    for (let again = true; ; again = false) {
      if (now() < holdUntil) throw new Error('the screen is left alone for a while');
      if (!token) await (signing ||= signIn().finally(() => { signing = null; }));      // one sign-in for all that wait for it
      const used = token, r = await post(...step);
      if (r.status !== 401) return r;
      if (token === used) token = '';                // it ran out (7 days), or the app was set up again
      if (!again) return r;
    }
  }
  const refused = r => r.status !== 200 || r.body?.ok === false;
  async function deliver(...step) {
    const r = await ask(...step);
    if (refused(r)) throw new Error(`the screen refused the page (${r.status})`);
    return r.body;
  }
  const command = (name, params) => [`/api/commands/${name}`, JSON.stringify(params)];
  const evalNow = async (code, ms) => String((await deliver(...command('evalJs', { code }), undefined, ms))?.data);
  // While one page takes the place of another, all that is said to it waits for the new one
  const evalJs = async (code, ms) => { while (gate) await gate; return evalNow(code, ms); };
  const LEAVE = "typeof poll==='function'&&(function(){var v=document.getElementById('v'),m=v&&v.querySelector('video');return JSON.stringify({poll:poll(),src:m&&m.getAttribute('src'),at:m&&m.currentTime,stands:!!v&&v.state()==='paused'})})()";
  const HERE = "typeof mood==='function'&&", open = () => film !== 'gone', busy = () => open() || talkUntil > now();

  const onePage = job => { const mine = paging.then(job); paging = mine.catch(() => {}); return mine; };       // the daily page and another assistant's never go over together
  const upload = (id, html = page(all, config.scenes, id, config.voice, !!config.typing, !!config.browser)) => deliver('/api/files/upload?root=app&path=talk-it-done.html', html, 'text/html');
  const load = () => deliver(...command('loadUrl', { url: SHOWN }));
  // -> true when the screen has these numbers. The page itself goes over at the start, when it is gone, and once a day
  const send = v => onePage(async () => {
    const t = now(); all = { ...v, at: clock(new Date(t)), offset: -new Date(t).getTimezoneOffset() };      // the Show's own clock runs on UTC
    if (t < holdUntil) return false;
    try {
      // Once a day the page is loaded again, but never away from under the user's finger, or with an answer on it
      if (open() || (loadedAt && (t - loadedAt < DAY || busy() || stirs || !['', 'home'].includes(where)) && await evalJs(`${HERE}numbers(${text(all)})`) === 'true')) { if (who === 'rachel' && worn && worn !== text(coat())) void tellShelf().catch(() => {}); return true; }         // a new day, a new colour
      loadedAt = 0;                                  // a send that fails halfway leaves the screen in an unknown state
      let id = chosen(choice), html;
      // The line's page is put together from an engine made elsewhere. When that fails the Show does not stay empty
      try { html = page(all, config.scenes, id, config.voice, !!config.typing, !!config.browser); } catch (err) { log(`the page of the chosen assistant cannot be made, the first one stays: ${err.message}`); choose(id = ASSISTANTS[0].id, choice); html = page(all, config.scenes, id, config.voice, !!config.typing, !!config.browser); }
      await upload(id, html); await load(); who = id;
    } catch (err) { say(err.message, err.message); return false; }
    loadedAt = t;
    say('ok', said ? 'the screen is back' : 'the screen has the numbers');
    return true;
  });
  // The user picked another assistant. The old page stays until the new one is over; then everything that goes to the Show waits, the old page gives its last
  // taps and its open video, and the new one gets all of it. One that does not come up is taken back, and so is the choice
  const change = id => onePage(async () => {
    if (id === who || now() < holdUntil) return;
    const was = who; let ready = () => {}, loaded = false;
    try {
      choose(id, choice); await upload(id);
      gate = new Promise(r => { ready = r; });
      const left = parse(await evalNow(LEAVE, 4000).catch(() => null)); keep(parse(left?.poll));
      await load(); loaded = true; await arrived(id); who = id; loadedAt = now(); where = 'home';
      await feed(left).catch(() => {}); log('another assistant is on the screen');
    } catch (err) {
      if (who !== id) { choose(was, choice); loadedAt = 0; }        // and the next numbers bring the whole page again
      log(`the assistant was not changed: ${err.message}`);
      if (loaded && who !== id) try { await upload(was); await load(); await arrived(was); loadedAt = now(); await feed(); } catch {}
    } finally { gate = null; ready(); }
  });
  async function arrived(id) {
    for (const end = Date.now() + patience; Date.now() < end && now() >= holdUntil; await new Promise(r => setTimeout(r, 150)))
      try { if (await evalNow(`typeof poll==='function'&&window.assistant===${text(id)}&&!window.fed`, 4000) === 'true') return; } catch {}       // it is loading
    throw new Error('its page did not come up');
  }
  // What is spoken, on top of the numbers for as long as it takes to hear and read it. Only text: the page puts it nowhere as HTML.
  // voice: how many seconds the voice takes for it, when that is known. A question (check is its id) stands there until the user has answered, five minutes at most; no words and no question takes it away
  async function talk({ you, text: words, check, seconds: voice, n }) {
    if (now() < holdUntil || (!words && check !== null)) return false;
    const seconds = !words ? 0 : voice > 0 ? Math.round(voice + 6) : Math.max(12, Math.round(8 + words.length / 12)), before = [talkUntil, shown];
    talkUntil = now() + (words && check ? 300 : seconds) * 1000;       // from here on: no video begins, and no file goes over
    if (words) shown = { you, words, check, n, until: talkUntil, voice: voice > 0 ? now() + voice * 1000 : 0 }; else if (shown?.check) shown = null;
    try { await evalJs(HERE + (!words ? 'confirm(null)' : check ? `confirm(${text(words)},${text(check)})` : `(confirm(null),say(${text(you || '')},${text(words)},${seconds}${voice > 0 || n > 0 ? `,${Number(voice) || 0}` : ''}${n > 0 ? `,${Number(n)}` : ''}))`)); }
    catch (err) { [talkUntil, shown] = before; log(`an answer was not shown: ${err.message}`); return false; }
    return true;
  }
  // How Rachel looks: listening, thinking, speaking, resting. aside: only that, without her page coming in
  async function mood({ mood: m, aside }) { look = { m, aside: !!aside, at: now() }; if (now() >= holdUntil) await evalJs(`${HERE}mood(${text(m)},${!!aside})`).catch(() => {}); }

  // --- the shelf: the same videos on the Show as on the PC, and the films of Rachel's scenes ---
  const files = id => ['jpg', 'mp4'].map(e => `${id}.${e}`).map(f => ({ name: `videos/${f}`, path: join(dir, f), size: statSync(join(dir, f), { throwIfNoEntry: false })?.size })).filter(f => f.size);
  // Also while somebody else is there: then Just Rachel has hers at once
  const acts = () => config.scenes === false ? [] : films(filmDir).map(f => ({ ...f, scene: f.name, name: `scenes/${f.name}.mp4` }));
  // The home with the cows: its loops are a home and no scenes, so they go over also where scenes are switched off
  const cows = () => herd(filmDir).filter(f => config.scenes !== false || COW.loops.includes(f.name)).map(f => ({ ...f, scene: f.name, name: `${COW.folder}/${f.name}.mp4` }));
  // want: the colour of today. coat: the one her cows have. Without all three loops of a colour on the Show it is ginger
  function coat() { const pick = picked(coated), want = coatOf(pick, new Date(now())), have = cows().filter(plays).map(f => f.scene); return { pick, want, coat: LIGHTS.every(l => have.includes(l + want)) ? want : COATS[0] }; }
  // What goes over: with Just Rachel there the cows first, and of these the colour that is seen
  const reels = () => { const list = cows(), { coat: c } = coat(), herd = [...list.filter(f => f.scene.endsWith(c)), ...list.filter(f => !f.scene.endsWith(c))]; return who === 'rachel' ? [...herd, ...acts()] : [...acts(), ...herd]; };
  const over = f => there?.has(f.name) && (there.get(f.name) ?? f.size) === f.size;           // an upload cut off halfway leaves a shorter file
  const wanted = () => shelf(join(dir, 'list.json')).filter(v => /^[\w-]{1,100}$/.test(v?.id) && files(v.id).some(f => f.name.endsWith('.mp4')));
  const ready = () => wanted().filter(v => files(v.id).every(over)).map(v => ({ id: v.id, name: String(v.name).slice(0, 40), part: String(v.part || '').slice(0, 12), day: String(v.day).slice(0, 10), time: clock(new Date(v.at)), seconds: Number(v.seconds) || 0 }));
  const plays = f => f.seconds && over(f);
  // What the page of the one who is there can play: a scene's name and its film
  // Her films with the cow come in the colour of the day, where there is one
  const inCoat = list => { if (who !== 'rachel') return list; const { coat: c } = coat(), mine = cows().filter(plays); return list.map(f => { const o = SCENES[f.scene].cow && mine.find(m => m.scene === f.scene + c); return o ? { ...o, scene: f.scene, src: o.name } : f; }); };
  const playable = () => inCoat(acts().filter(plays));
  // For her page: the colour, and the loops and plays in it that are on the Show
  const cowsNow = () => { const c = coat(); worn = text(c); return `,typeof cow==='function'&&cow(${worn}),typeof loops==='function'&&loops(${text(cows().filter(f => plays(f) && f.scene.endsWith(c.coat) && !COW.over.includes(f.scene)).map(f => ({ name: f.scene, size: f.size })))})`; };
  const shelves = () => `videos(${text(ready())}),typeof films==='function'&&films(${text(playable().map(f => ({ name: f.scene, rank: SCENES[f.scene].rank, late: SCENES[f.scene].late, mood: SCENES[f.scene].mood, seconds: f.seconds, src: f.src })))})${who === 'rachel' ? cowsNow() : ''}`;
  const tellShelf = async () => { while (gate) await gate; return evalNow(`${HERE}(${shelves()},true)`); };          // the list of the one who is there then
  const inLine = job => { const mine = line.then(job); line = mine.catch(() => {}); return mine; };          // one file at a time
  const list = () => inLine(async () => {
    const found = new Map();
    for (const folder of ['videos', ...acts().length ? ['scenes'] : [], ...cows().length ? [COW.folder] : []]) {
      const r = await ask(...command('fileList', { root: 'app', path: folder }));
      if (refused(r) && !/no such folder/i.test(r.body?.error)) throw new Error(`the screen did not list its ${folder} (${r.status})`);
      const d = r.body?.data, list = refused(r) ? [] : Array.isArray(d) ? d : d?.entries || d?.files;           // no folder: nothing was sent yet
      if (!Array.isArray(list)) throw new Error(`the screen did not list its ${folder}`);
      for (const e of list) if (typeof e?.name === 'string' && !e.dir) found.set(`${folder}/${e.name}`, Number.isFinite(e.size) ? e.size : undefined);
    }
    there = found;
  });
  const kind = f => f.scene ? 'scene' : 'video';
  async function bring(some) {
    for (const f of some) if (!over(f)) await inLine(async () => {        // what is there need not wait for what is on its way
      if (over(f)) return;
      let bytes; try { bytes = readFileSync(f.path); } catch { throw new Error(`a ${kind(f)} could not be read`); }       // the system's own message names the file
      there?.delete(f.name);
      const r = await ask(`/api/files/upload?root=app&path=${f.name}`, bytes, f.name.endsWith('.jpg') ? 'image/jpeg' : 'video/mp4', 180_000);
      if (refused(r) || (r.body?.size ?? f.size) !== f.size) throw new Error(`a ${kind(f)} did not get over whole (${r.status})`);
      there?.set(f.name, f.size);
    });
  }
  // -> true when the Show has them all. Not while the user watches or reads: whoever calls it tries again
  async function stock() {
    if (busy() || now() < holdUntil) return false;
    owed = false; let whole = true;             // owed may come back meanwhile, from a new page or a new film: that is no failure, only another round
    try {
      await list(); await tellShelf();
      const mine = wanted().map(v => files(v.id)), scenes = reels(), keep = new Set([...mine.flat(), ...scenes].map(f => f.name));
      // An empty list here is a list that got lost, not a wish to delete everything
      for (const name of [...there.keys()].filter(n => !keep.has(n) && (n.startsWith('videos/') ? mine : scenes.filter(f => f.name.split('/')[0] === n.split('/')[0])).length)) {
        if (busy()) { owed = true; return false; }
        await inLine(() => ask(...command('fileDelete', { root: 'app', path: name }))); there.delete(name);
      }
      for (const some of [...mine, ...scenes.filter(f => f.seconds).map(f => [f])].filter(l => !l.every(over))) {
        if (busy()) { owed = true; return false; }
        try { await bring(some); } catch (err) { if (err.message === AWAY || now() < holdUntil) throw err; owed = true; whole = false; say(`${kind(some[0])} ${err.message}`, `a ${kind(some[0])} is not over: ${err.message}`); }      // the others still go
        await tellShelf();
      }
      return whole;
    } catch (err) { owed = true; if (err.message !== AWAY && now() >= holdUntil) log(`the videos are not all over: ${err.message}`); return false; }
  }

  // --- a video ---
  async function prepare(id) {
    if (!wanted().some(v => v.id === id)) throw new Error('it is not on the shelf');
    if (!there) await list();
    await bring(files(id)); await tellShelf();
  }
  async function play(id, byPc) {
    if (await evalJs(`${HERE}playVideo(${text(id)},${!!byPc})`) !== 'true') throw new Error('the page did not open it');
    starts++; film = 'on'; auto = !!byPc;
  }
  async function steer(what, n) {
    if (!STEER.includes(what)) return;
    await evalJs(`(function(){var v=document.getElementById('v');if(v)v.cmd(${text(what)},${Number(n) || 0});return true})()`);
    if (what === 'stop') { starts++; film = 'gone'; }
  }
  // A scene Rachel plays. The page keeps it back while something stands in front of her, and lets it go when that takes long
  async function act(name, quiet) { if (/^[a-z]{1,12}$/.test(name) && !open() && now() >= holdUntil) await evalJs(`${HERE}typeof scene==='function'&&scene(${text(name)},${!!quiet})`).catch(() => {}); }
  // What can come by now: only on Just Rachel's page, and only while it rests
  const passing = () => who === 'rachel' ? playable().map(f => f.scene).filter(n => !SCENES[n].rank) : [], rests = () => still && !busy();
  const sceneMs = name => who === 'line' ? config.scenes === false ? 0 : lasts(LINE[name]?.seconds) : lasts(playable().find(f => f.scene === name)?.seconds);      // 0 when its film is not on the Show
  const openPage = async p => { if (['today', 'past', 'sessions'].includes(p)) await evalJs(`${HERE}openPage(${text(p)})`); };

  // --- the board, and what comes back ---
  // Only what is new goes over: main.mjs sends it every half minute, with another `at` each time
  async function sessions({ at: _, ...b } = {}) {
    board = text(b);
    if (board === given || now() < holdUntil) return;
    const mine = board;
    try { if (await evalJs(`${HERE}sessions(${mine})`) === 'true') given = mine; } catch {}
  }
  // The user's last requests with their answers, for a page that shows them
  async function turns({ turns: list }) {
    if (!Array.isArray(list)) return;
    turnsNow = text(list.slice(-6)); if (now() >= holdUntil) await evalJs(`${HERE}typeof turns==='function'&&turns(${turnsNow})`).catch(() => {});
  }
  // A page that was just loaded has no mark of ours yet: it gets everything in one go. left: the open video of the page before it, which goes on where it was.
  // The video comes first, then how she looks, then the words, because each of them holds the one before
  async function feed(left) {
    const mine = board, t = now(), src = /^videos\/([\w-]{1,100})\.mp4$/.exec(left?.src || ''), does = ['window.fed=1'];
    given = ''; owed = true; agentsAt = -Infinity;
    if (there) does.push(shelves());
    if (all) does.push(`numbers(${text(all)})`);
    if (mine) does.push(`sessions(${mine})`);
    if (turnsNow) does.push(`typeof turns==='function'&&turns(${turnsNow})`);
    if (src) does.push(`(window.videoAt={${text(left.src)}:${Number(left.at) || 0}}),playVideo(${text(src[1])},${auto})${left.stands ? "&&document.getElementById('v').cmd('pause')" : ''}`);
    // As long as the page itself keeps it (show() there)
    if (look && look.m !== 'resting' && t - look.at < (['listening', 'speaking'].includes(look.m) ? 120_000 : 2_400_000)) does.push(`mood(${text(look.m)},${look.aside})`);
    if (shown && shown.until - t > 1000) does.push((shown.check ? `confirm(${text(shown.words)},${text(shown.check)})` : `say(${text(shown.you || '')},${text(shown.words)},${Math.round((shown.until - t) / 1000)}${shown.voice > t || shown.n > 0 ? `,${Math.max(0, shown.voice - t) / 1000}` : ''}${shown.n > 0 ? `,${Number(shown.n)}` : ''})`));
    await evalNow(`${HERE}(${does.join()},true)`);
    given = mine;
  }
  // What the user tapped, from a page. The pick of an assistant stays here; one that is older than the 12 seconds the page waits for it is not wanted any more
  function keep(p) {
    const list = taps(p?.taps), pick = list.findLast(t => t.do === 'assistant');
    for (const t of list) if (t.do === 'hush' && !shown?.check || ['yes', 'no'].includes(t.do) && shown?.check && t.n === shown.check) shown = null;       // the user has seen it, or answered it
    late.push(...list.filter(t => !['assistant', 'cow'].includes(t.do)).map(t => ({ ...t, at: now() })));
    // The colour of the cows, a setting of her own. What is older than the page waits for is not wanted any more
    if (who === 'rachel') for (const t of list) if (t.do === 'cow' && t.age < 12_000 && pickCoat(t.n, coated)) void tellShelf().catch(() => {});
    if (pick && !known(pick.n)) log('an assistant that does not exist was asked for'); else if (pick && pick.age < 12_000) changing = change(pick.n);
  }
  // The agents that run here. Every ten seconds while the user is on their page, at once when the user comes there, and else once a minute, then without any title: those are on the Show only while the user looks at them
  async function tellAgents() {
    const here = where === 'agents', t = now(); if (!agents || agentsNow || gate || t - agentsAt < (here ? 10_000 : 60_000) && (agentsAll || !here)) return;
    agentsNow = true; agentsAt = t; agentsAll = here; let v = null; try { v = agents(); } catch {}
    try { await evalJs(`${HERE}typeof agents==='function'&&agents(${text(here || !v ? v : { agents: v.agents, sessions: v.sessions, about: v.about })})`, 4000); } catch {} finally { agentsNow = false; }
  }
  // -> { taps, page, auto }, or null when there is no answer
  async function poll() {
    if (now() < holdUntil) return null;
    const began = starts, ask4 = () => evalJs("typeof poll==='function'&&(window.fed?poll():'new')", 4000);
    let p;
    try { p = await ask4(); if (p === 'new') { await feed(); p = await ask4(); } }
    // One missed answer is not the end: what the Show hears still counts as the video
    catch { still = false; if (began === starts && open() && ++missed >= 5) film = 'gone'; return null; }
    p = parse(p); missed = 0; where = PAGES.includes(p?.page) ? p.page : ''; stirs = p?.rests === false; still = p?.rests === true;
    if (began === starts) { film = FILM.includes(p?.film) ? p.film : 'gone'; auto = p?.auto === true; }     // else it was asked before the video began
    keep(p); void tellAgents(); const t = now();
    return { taps: late.splice(0).map(({ at, ...x }) => ({ ...x, age: x.age + t - at })), page: where, auto: open() && auto };
  }
  // Not there: it may only be starting, as after an install or a power cut, so look again soon
  return { send, talk, mood, prepare, play, steer, openPage, act, passing, rests, sceneMs, sessions, turns, poll, stock, busy, film: () => film, who: () => who, changed: () => changing, owe: () => { owed = true; }, owed: () => owed,
    wait: () => Math.max(said === AWAY ? 30_000 : every, holdUntil - now()) };
}

// --- run ---
// For main.mjs too: the page in a browser on this PC, its port, key and mode, or null. And is there a broker, without which nobody can speak?
export const browserNow = () => { try { return parse(readFileSync(CONFIG, 'utf8'))?.browser || null; } catch { return null; } };
const hasVoice = () => { try { return !!parse(readFileSync(DESK, 'utf8'))?.mqtt?.url; } catch { return false; } };
function readConfig() {
  const fail = m => { console.error(m); process.exit(78); };   // 78 = bad config, as in main.mjs
  let c;
  try {
    if (statSync(CONFIG).mode & 0o077) fail(`${CONFIG} can be read by others: chmod 600 it`);
    c = JSON.parse(readFileSync(CONFIG, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') { console.log(`the screen is not set up: there is no ${CONFIG}`); process.exit(0); }
    fail(`cannot read ${CONFIG}: ${err instanceof SyntaxError ? 'it is not valid JSON' : err.code || 'unknown error'}`);
  }
  const b = c?.browser;
  if (b && !(Number.isInteger(b.port) && b.port > 0 && b.port < 65536 && /^[\w-]{43}$/.test(b.key))) fail('screen.json: the browser needs its port and its key: run scripts/screen');
  if (!b && (!/^https?:\/\//.test(c?.url) || !URL.canParse(c.url))) fail('screen.json needs a url such as http://192.0.2.10:2324');
  if (!b && (!c.password || typeof c.password !== 'string')) fail('screen.json needs the password of the screen');
  const everyMinutes = c.everyMinutes ?? 5;
  if (!(everyMinutes >= 1 && everyMinutes <= 60)) fail('screen.json: everyMinutes is a number from 1 to 60');
  return { ...(b ? { browser: b, voice: hasVoice(), typing: typingOf(b, hasVoice()) } : { url: c.url, password: c.password }), everyMinutes, scenes: c.scenes !== false };
}
// May there be sound now? Voice on is the hours the user set in Home Assistant, and its off switch
const status = () => { try { const s = parse(readFileSync(join(STATE, 'status.json'), 'utf8')); return Date.now() - s.at < 20_000 ? s : null; } catch { return null; } };
const awake = () => { const s = status(); return !!s?.voice && !s.quiet; };
const live = createSessions(), numbersNow = () => readNumbers({ sessions: live.list });
async function main([mode, file]) {
  if (mode === '--preview' && file) { writeFileSync(file, page({ ...numbersNow(), at: clock(new Date()), offset: -new Date().getTimezoneOffset() }, true, chosen())); return console.log('wrote the page, sent nothing'); }
  if (mode && mode !== '--once') { console.error('usage: screen.mjs [--once | --preview FILE]'); process.exit(2); }
  const config = readConfig(); let pollNow = () => {};
  if (mode && config.browser) { console.error('--once is for a Show: the page in the browser is kept up to date by itself'); process.exit(2); }
  // Its errors name the port at most
  // What is tapped and typed goes to main.mjs as a file, sealed when there is a key. One that nobody took is not left lying there, and is too old by then
  let count = 0; const hand = list => { const file = at(`${TAP}${Date.now()}-${++count}.json`), b = { at: Date.now(), taps: list }; whole(file, config.browser ? seal(config.browser.key, CHANNEL, b) : JSON.stringify(b)); return file; };
  const typed = config.typing && (d => {
    const w = wish(d); if (!w) return 'That was not a request that can be sent. Nothing was sent.';
    if (!status()) return 'The program that talks to your sessions does not run, so nothing was sent. scripts/doctor says why.';
    if (w.do === 'answer' && !existsSync(join(STATE, 'questions', `${w.n}.json`))) return 'That question is no longer open, so nothing was sent.';      // its hook waits no more
    const file = hand([w]); setTimeout(() => rmSync(file, { force: true }), 12_000).unref(); return '';
  });
  const browser = config.browser && await createBrowser({ port: config.browser.port, key: config.browser.key, typed, talking: config.typing ? createTalking() : null, away: AWAY, opened: () => pollNow() }).catch(err => { console.error(err.code === 'EADDRINUSE' ? `port ${config.browser.port} is taken: scripts/screen --port takes another one` : `the page cannot be served: ${err.code || err.name}`); process.exit(1); });
  const screen = createScreen({ config, agents: createAgents(), app: browser?.post, ...(browser && { herd: homeFilms }) });
  if (mode) process.exit(await screen.send(numbersNow()) ? 0 : 1);
  console.log(`screen started, every ${config.everyMinutes} minutes`);
  mkdirSync(SCREEN_DIR, { recursive: true, mode: 0o700 }); for (const f of [PLAYING, SPOKEN, TURNS]) rmSync(f, { force: true });          // the user's words of before do not stay lying there
  for (const f of readdirSync(SCREEN_DIR)) if (f.startsWith(TAP)) rmSync(at(f), { force: true });          // too old by now
  const wait = ms => new Promise(r => setTimeout(r, ms)), log = console.log, queued = new Set();
  let ears = false, listens = false, dark = 0, soon = false, wake = () => {}, noted = 'gone', turn = Promise.resolve();
  const look = createMoments(), pass = createPassing(Math.random, [clockHour(own.hours.from), clockHour(own.hours.to)]);
  let v = null, played = 0;
  // -> how many ms it takes, 0 when it does not play
  function scene(name) {
    const ms = screen.sceneMs(name); if (!ms || (!ANSWERS.includes(name) && Date.now() - played < 60_000)) return 0;
    played = Date.now(); look.played(); pass.played(name); screen.act(name, !awake()); return ms;
  }
  pollNow = () => { soon = true; wake(); };
  // main.mjs counts ten seconds from the file's last touch. After the end it is left as it was: the Show sends what it heard a little later
  const note = () => { noted = screen.film(); if (noted !== 'gone') whole(PLAYING, noted); };
  async function start(id, byPc) { rmSync(NEW, { force: true }); await screen.play(id, byPc); note(); pollNow(); }
  async function fresh(id) {                         // Claude has just made it
    while (screen.busy()) await wait(1000);          // after what is being said
    if (!queued.has(id)) return;                     // the user asked for it themselves meanwhile
    if (awake()) await screen.prepare(id);
    while (screen.busy()) await wait(1000);
    if (!queued.has(id)) return;
    if (awake()) {
      const ms = scene('popcorn'); if (ms) { await wait(ms); while (screen.busy()) await wait(1000); if (!queued.has(id)) return; }      // the user may have spoken meanwhile, or said stop
      if (awake()) await start(id, true); else whole(NEW, '');
    } else whole(NEW, '');       // made at night: the page says so, and the user asks for it
    queued.delete(id);
  }
  async function video({ do: what, id, page: p, seconds }) {
    if (what === 'shelf' || what === 'new') screen.owe();
    if (what === 'shelf') return;
    if (what === 'open') return screen.openPage(p);
    if (what === 'new') { queued.add(id); const mine = turn.then(() => fresh(id)); turn = mine.catch(() => {}); return mine; }
    if (what === 'start') { queued.clear(); queued.add(id); await Promise.all([screen.prepare(id), wait(3500)]); return queued.delete(id) && start(id, false); }     // after "Here is the video."
    await screen.steer(what, seconds);
    if (what === 'stop') { queued.clear(); rmSync(PLAYING, { force: true }); }
    pollNow();
  }
  const take = { 'spoken.json': screen.talk, 'mood.json': m => screen.mood(m).then(() => { ears = listens = m.mood === 'listening'; pollNow(); }), 'sessions.json': screen.sessions, 'act.json': a => scene(a.name), 'turns.json': screen.turns,          // pollNow: the user may speak next, and then the video must be known to stand still
    'video.json': s => video(s).catch(err => { if (queued.delete(s.id)) whole(NEW, ''); log(`the video did not play: ${err.message}`); }) };
  watch(SCREEN_DIR, (_, name) => {
    if (!Object.hasOwn(take, name || '')) return;                      // a half-written copy, or a file of its own
    let s; try { s = parse(readFileSync(at(name), 'utf8')); rmSync(at(name)); } catch { return; }      // already taken
    if (s && Date.now() - s.at < 30_000) take[name](s);
  });
  // Voice went off: at once when Home Assistant says so, and after half a minute when nobody can tell
  function silenced() { if (awake()) { dark = 0; return false; } dark ||= Date.now(); return status()?.homeAssistant === true || Date.now() - dark > 30_000; }
  async function follow() {                          // one call at a time, however slow the Show is
    for (;;) {
      soon = false;
      const p = await screen.poll(), was = noted;
      if (p?.taps.length) hand(p.taps);
      if (screen.film() !== was) { note(); if (was === 'gone') rmSync(NEW, { force: true }); }       // the user found it themselves
      if (p && ears) { ears = false; if (screen.film() === 'gone') rmSync(PLAYING, { force: true }); }      // it was over before the user spoke: the user's request counts
      if (p?.auto && silenced()) await screen.steer('stop').catch(() => {});
      if (!soon) await new Promise(r => { const t = setTimeout(r, !p ? 5000 : p.page === 'sessions' || listens ? 400 : 700); wake = () => { clearTimeout(t); r(); }; });
    }
  }
  // A film that is new or changed goes over once it looks the same twice: nobody is writing it any more
  const filmed = () => JSON.stringify([config.scenes ? films() : [], cowFilms()]);
  let known = filmed(), last = known;
  async function stockUp() { for (;;) { const is = filmed(); if (is !== known && is === last) { known = is; screen.owe(); } last = is; if (screen.owed() && !screen.busy() && !await screen.stock() && !screen.busy()) await wait(screen.wait()); await wait(1000); } }
  setInterval(() => { if (screen.film() !== 'gone') note(); }, 2000);
  const sendAll = async () => { v = numbersNow(); await screen.send({ ...v, video: existsSync(NEW) }); };
  setInterval(() => { scene(look(v, awake())) || scene(pass(screen.passing(), screen.rests())); }, 20_000);
  await sendAll(); follow(); stockUp(); await wait(screen.wait());
  for (;;) { await sendAll(); await wait(screen.wait()); }
}
if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) await main(process.argv.slice(2));
