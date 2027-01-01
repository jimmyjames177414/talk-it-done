// The page of the Show in a browser on this PC. It stands where the app Kiosk Satellite stands otherwise: post() takes the calls that screen.mjs makes to the app, and
// hands them to the page through show/browser.html, which asks for the next one again and again. So it is live again by itself after a restart, or when the PC or the tab slept.
// It listens on 127.0.0.1 only. The outer page holds nothing and needs no key; it gets the key once, for a code that
// scripts/screen printed: good for one time and 15 minutes, and only its hash is kept, in a file. Everything else needs the key, and the inner page and its films a ticket that only the key gets,
// new each time the page is loaded. A request that is typed there needs the key too, and the tab that has the page now (/say). So does what is spoken there and read out there: /ears, /hear and /voice, with talking.mjs behind them. What another web page sends is refused by its Host, its Origin and what the browser says about where it comes from. Nothing here is logged.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { COATS } from './assistants.mjs';
import { COW, LIGHTS, cowFilms, films } from './scenes.mjs';
import { MOST_SOUND, PIECE, samples } from './talking.mjs';
import { plain } from './typing.mjs';
import { FILMS, SHELF } from './videos.mjs';

const OUTER = readFileSync(join(import.meta.dirname, 'show/browser.html'), 'utf8').replace(/\{\{((?:typing|talk|ask|calls)\.\w+)\}\}/g, (_, f) => readFileSync(join(import.meta.dirname, 'show', f), 'utf8').trim()), HOLD_MS = 25_000, LOAD_MS = 15_000, MOST = 100_000;
const CLOSED = "default-src 'none'; base-uri 'none'; form-action 'none'";
const POLICY = {
  outer: n => `${CLOSED}; script-src 'nonce-${n}'; style-src 'nonce-${n}'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'`,
  inner: n => `${CLOSED}; script-src 'nonce-${n}'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self'; frame-ancestors 'self'`,      // its drawings set styles in their markup, and it makes the picture of the herd itself (blob:)
};
const KINDS = { mp4: 'video/mp4', jpg: 'image/jpeg' }, ALWAYS = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin' };
// The microphone for the outer page alone, and there only when it can be talked to. Sound that it plays needs no leave: it comes as an answer to itself, not from an address
const MAY = mic => ({ 'Permissions-Policy': `microphone=${mic ? '(self)' : '()'}, camera=(), display-capture=(), geolocation=()` });
const BUSY = 'That was too much at once. Wait a moment, and say it again. Nothing was sent.', NONE = 'No program for that answers on this PC. In a terminal: scripts/speech, or scripts/doctor when it was there already.';
export const CODE = join(dirname(SHELF), 'code.json'), CODE_MS = 15 * 60_000;       // { hash, until }, written by scripts/screen
// The films of Just Rachel's home: the user's own when a colour is there in every light, else the three small ones that the demo has too
const SMALL = join(import.meta.dirname, '../../examples/films');
export const homeFilms = dir => { const own = cowFilms(dir), has = n => own.some(f => f.name === n && f.seconds); return COATS.some(c => LIGHTS.every(l => has(l + c))) ? own : cowFilms(SMALL); };
export const hash = t => createHash('sha256').update(String(t)).digest(), ok = data => ({ status: 200, body: { ok: true, data } });

// typed(d): what was typed or clicked below the page, -> '' when it goes on its way, else why not in plain words. Without it that door is shut. talking: createTalking() of talking.mjs, for a page that can be talked to. opened(): a page was loaded and wants everything. away: the text of the error when no page is there
export async function createBrowser({ port, key, away, typed = null, talking = null, opened = () => {}, dir = SHELF, filmDir = FILMS, codeFile = CODE }) {
  const good = hash(`Bearer ${key}`), asked = new Map();                       // asked: what the page has not answered yet, by its number
  let html = '', ticket = '', tab = '', due = false, loading = false, waits = null, there = 0, queue = [], count = 0;      // tab: the one that is used, the newest. there: until when it counts as there

  // The films lie on this PC already, so nothing is copied, and what is not wanted any more is not deleted here
  const folder = name => name === 'videos' ? (() => { try { return readdirSync(dir).filter(f => /^[\w-]{1,100}\.(mp4|jpg)$/.test(f)).map(f => ({ name: f, path: join(dir, f), size: statSync(join(dir, f)).size })); } catch { return []; } })()
    : (name === 'scenes' ? films(filmDir) : name === COW.folder ? homeFilms(filmDir) : []).map(f => ({ name: `${f.name}.mp4`, path: f.path, size: f.size }));

  const end = (a, status, body = '', more = {}) => { a.writeHead(status, { ...ALWAYS, ...more }); a.end(body); };
  const document = (a, text, policy, more) => { const n = randomBytes(16).toString('hex'); end(a, 200, text.replaceAll('<script>', `<script nonce=${n}>`).replaceAll('<style nonce>', `<style nonce=${n}>`), { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy(n), ...more }); };
  function film(q, a, f) {                           // in pieces, as a browser asks for it
    const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = Math.min(m?.[2] ? +m[2] : Infinity, f.size - 1);
    if (from > to) return end(a, 416, '', { 'Content-Range': `bytes */${f.size}` });
    a.writeHead(m ? 206 : 200, { ...ALWAYS, 'Content-Type': KINDS[f.name.slice(-3)], 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(m ? { 'Content-Range': `bytes ${from}-${to}/${f.size}` } : {}) });
    createReadStream(f.path, { start: from, end: to }).on('error', () => a.destroy()).pipe(a);
  }

  // One thing at a time goes to the page, with the time here. Its next question brings the answer to the last one
  function answer(what, ms, status = 200) { const a = waits; waits = null; clearTimeout(a.timer); there = Date.now() + ms; end(a, status, JSON.stringify({ ...what, now: Date.now() }), { 'Content-Type': 'application/json' }); }
  function pump() {
    if (!waits) return;
    if (due && html) { due = false; loading = true; ticket = randomBytes(24).toString('hex'); return answer({ do: 'page', src: `/${ticket}/` }, LOAD_MS); }
    const c = queue.shift(); if (c) { const ms = c.until - Date.now(); answer({ do: 'run', id: c.id, code: c.code, ms }, ms + 1000); }
  }
  function next(a, d) {
    if (typeof d?.tab !== 'string') return end(a, 400);
    if (d.tab !== tab) {
      if (tab && d.take !== true) return end(a, 409);          // another tab has it
      if (waits) answer({}, 0, 409); tab = d.tab; due = true; loading = false;
    }
    if (d.got) asked.get(d.got.id)?.(String(d.got.data));
    if (waits) answer({ do: 'wait' }, 0);
    a.timer = setTimeout(() => answer({ do: 'wait' }, 5000), HOLD_MS); a.on('close', () => { if (waits === a) { waits = null; clearTimeout(a.timer); there = 0; } });
    waits = a; there = Infinity; if (loading) { loading = false; opened(); } pump();
  }

  // A request from the page itself. Neither a tab that lost the page nor one that never had it
  function say(a, d) {
    if (!typed) return end(a, 404);
    if (!tab || d?.tab !== tab) return end(a, 409);
    let no; try { no = typed(d); } catch { return end(a, 500); }
    end(a, 200, JSON.stringify({ no }), { 'Content-Type': 'application/json' });
  }

  // The same tab, and what it says goes to the speech program of this PC and comes back as words. It sends nothing to a session: the page does that, with /say
  const json = (a, d) => end(a, 200, JSON.stringify(d), { 'Content-Type': 'application/json' }), left = a => { const c = new AbortController(); a.on('close', () => { if (!a.writableFinished) c.abort(); }); return c.signal; };
  async function ears(a, d) { if (!talking) return end(a, 404); if (!tab || d?.tab !== tab) return end(a, 409); json(a, await talking.ready()); }
  async function hear(a, body) {
    const sound = samples(body); if (!sound) return end(a, 400);
    const r = await talking.hear(sound, left(a));
    json(a, r.text !== undefined ? { text: r.text } : r.gone ? { gone: true, no: NONE } : { no: r.busy ? BUSY : 'Speech to text did not manage that, so nothing was sent. Try it again. scripts/doctor says whether it runs.' });
  }
  async function voice(a, d) {
    if (!talking) return end(a, 404); if (!tab || d?.tab !== tab) return end(a, 409);
    const text = typeof d.text === 'string' ? plain(d.text) : ''; if (!text || text.length > PIECE) return end(a, 400);
    const r = await talking.speak(text, left(a)); if (r.sound) return end(a, 200, r.sound, { 'Content-Type': 'audio/wav' });
    json(a, r.gone ? { gone: true, no: NONE } : { no: 'The voice on this PC did not manage that, so read it here. scripts/doctor says whether it runs.' });
  }

  // The key for the code, once: the file goes before the key does. A wrong one spends nothing, it has 32 random bytes to guess
  function trade(a, d) {
    let is; try { is = JSON.parse(readFileSync(codeFile, 'utf8')); } catch {}
    if (typeof d?.code !== 'string' || !/^[0-9a-f]{64}$/.test(is?.hash) || !timingSafeEqual(hash(d.code), Buffer.from(is.hash, 'hex')) || !(Date.now() < is.until)) return end(a, 401);
    try { rmSync(codeFile); } catch { return end(a, 401); }
    end(a, 200, JSON.stringify({ key }), { 'Content-Type': 'application/json' });
  }

  const server = createServer((q, a) => {
    const own = `127.0.0.1:${port}`, { host, origin, authorization, 'sec-fetch-site': site } = q.headers;
    // A foreign page gives itself away in one of the three, also one whose name was made to point at this PC
    if (host !== own || origin !== undefined && origin !== `http://${own}` || site !== undefined && !['same-origin', 'none'].includes(site)) return end(a, 403);
    if (q.method === 'GET') {
      if (q.url === '/') return document(a, OUTER, POLICY.outer, { 'X-Frame-Options': 'DENY', ...MAY(!!talking) });
      const [, t, name, file] = /^\/([0-9a-f]{48})\/(?:(\w+)\/([\w-]+\.(?:mp4|jpg))(?:\?\d+)?)?$/.exec(q.url) || [];
      if (!t || !ticket || !timingSafeEqual(hash(t), hash(ticket))) return end(a, 404);
      if (!name) return document(a, html, POLICY.inner, MAY(false));
      const f = folder(name).find(f => f.name === file); return f ? film(q, a, f) : end(a, 404);
    }
    if (q.method !== 'POST' || !['/next', '/say', '/key', '/ears', '/hear', '/voice'].includes(q.url)) return end(a, 404);
    if (origin === undefined) return end(a, 403);
    if (q.url !== '/key' && !timingSafeEqual(hash(authorization), good)) return end(a, 401);
    // Sound comes as it is, and its tab stands beside it. What is too long is not even taken in
    if (q.url === '/hear') {
      if (!talking) return end(a, 404); if (!tab || q.headers['x-tab'] !== tab) return end(a, 409);
      if (q.headers['content-type'] !== 'audio/wav' || !(Number(q.headers['content-length']) <= MOST_SOUND)) return end(a, 413, '', { Connection: 'close' });
      const parts = []; return void q.on('data', d => parts.push(d)).on('end', () => hear(a, Buffer.concat(parts)).catch(() => a.destroy())).on('error', () => {});
    }
    let body = ''; q.setEncoding('utf8').on('data', d => { body += d; if (body.length > MOST) q.destroy(); }).on('end', () => { let d; try { d = JSON.parse(body); } catch {} Promise.resolve(({ '/key': trade, '/say': say, '/next': next, '/ears': ears, '/voice': voice })[q.url](a, d)).catch(() => a.destroy()); }).on('error', () => {});
  });
  await new Promise((yes, no) => server.once('error', no).listen(port, '127.0.0.1', yes));
  port = server.address().port;

  // What screen.mjs asks of the app. code: made there, never by a page
  function run(code, ms) {
    if (there < Date.now()) return Promise.reject(new Error(away));
    const id = ++count, c = { id, code, until: Date.now() + ms };
    return new Promise((yes, no) => {
      const over = f => v => { clearTimeout(t); asked.delete(id); queue = queue.filter(q => q !== c); f(v); }, t = setTimeout(() => over(no)(new Error(away)), ms);      // one that comes too late is not done after all
      asked.set(id, over(yes)); queue.push(c); pump();
    });
  }
  async function post(path, body, _type, ms) {
    if (path.startsWith('/api/files/upload')) { if (path.endsWith('=talk-it-done.html')) html = body; return ok(); }
    const p = JSON.parse(body);
    if (path.endsWith('/fileList')) return ok(folder(p.path).map(({ name, size }) => ({ name, size })));
    if (path.endsWith('/loadUrl')) { due = true; pump(); }
    return ok(path.endsWith('/evalJs') ? await run(p.code, Math.min(ms, 10_000)) : undefined);
  }
  return { post, port, close: () => { server.closeAllConnections(); return new Promise(r => server.close(r)); } };
}
