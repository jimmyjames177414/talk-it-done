// The page in a browser on this PC: the real two programs with a pretend home and made-up sessions, a real Chrome, and web pages that mean harm
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { CODE_MS, createBrowser, hash } from '../service/src/browser.mjs';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { page } from '../service/src/screen.mjs';
import { chrome, startChrome } from './chrome.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-browser-')), REPO = resolve(import.meta.dirname, '..'), children = new Set();
after(() => { for (const p of children) p.kill('SIGKILL'); rmSync(ROOT, { recursive: true, force: true }); });
const SID = '11111111-0000-4000-8000-000000000000', KEY = 'k'.repeat(43), AWAY = 'the screen does not answer', wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, ok, ms = 20_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) { const v = await ok(); if (v) return v; } throw new Error(`timed out: ${what}`); };
const freePort = async () => { const s = createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const { port } = s.address(); await new Promise(r => s.close(r)); return port; };
// One request as any program could send it. Its own headers only
const ask = (port, path, { method = 'GET', body, host = `127.0.0.1:${port}`, at = '127.0.0.1', ...headers } = {}) => new Promise((yes, no) => { const q = request({ host: at, port, path, method, headers: Object.fromEntries(Object.entries({ host, ...headers }).filter(([, v]) => v !== undefined)) }, a => { let t = ''; a.on('data', d => { t += d; }).on('end', () => yes({ status: a.statusCode, headers: a.headers, text: t })); }).on('error', no); q.end(body); });
const next = (port, body, more = {}) => ask(port, '/next', { method: 'POST', body: JSON.stringify(body), origin: `http://127.0.0.1:${port}`, authorization: `Bearer ${KEY}`, ...more });

// As scripts/screen leaves it
const leave = (file, code, until = Date.now() + CODE_MS) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, JSON.stringify({ hash: hash(code).toString('hex'), until })); };
let boxes = 0;
// The two programs in a home of their own. broker: an address where none answers, so that only the setting is there
async function box({ broker = null } = {}) {
  const home = join(ROOT, `home${++boxes}`), at = (...p) => join(home, ...p), port = await freePort(), put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true }); writeFileSync(at(p), typeof d === 'string' ? d : JSON.stringify(d), { mode: 0o600 }); };
  put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64), mqtt: { url: broker, username: 'u', password: 'p' } }); put('.config/talk-it-done/screen.json', { browser: { port, key: KEY } });
  const session = (name, more = {}) => put(`.claude/sessions/${process.pid}.json`, { pid: process.pid, sessionId: SID, name, cwd: '/work/zebra', kind: 'interactive', status: 'idle', messagingSocketPath: at('no.sock'), ...more }); session('Zebra website');
  const line = d => JSON.stringify({ timestamp: new Date().toISOString(), ...d }); put(`.claude/projects/-work-zebra/${SID}.jsonl`, `${line({ type: 'user', message: { content: 'Paint the giraffe' } })}\n${line({ type: 'assistant', message: { model: 'claude-opus-5-6', content: [{ type: 'text', text: 'The giraffe has its spots now.' }] } })}\n${line({ type: 'system', subtype: 'turn_duration' })}\n`);
  let log = ''; const env = { HOME: home, PATH: process.env.PATH };
  const start = name => { const p = spawn(process.execPath, [join(REPO, `service/src/${name}.mjs`)], { env }); children.add(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); return { p, stop: () => new Promise(r => { if (p.exitCode !== null) return r(); p.once('exit', r); p.kill('SIGKILL'); }) }; };
  const screen = start('screen'); await until('the page', () => ask(port, '/').then(r => r.status === 200, () => false)); await until('its folder', () => existsSync(at('.local/state/talk-it-done/screen')));
  return { home, at, put, port, session, start, screen, main: start('main'), log: () => log, address: `http://127.0.0.1:${port}/`, code(c = 'c'.repeat(43), until) { leave(at('.local/state/talk-it-done/screen/code.json'), c, until); return `http://127.0.0.1:${port}/#code=${c}`; } };
}
const IN = "document.getElementById('page').contentWindow", SAYS = "document.getElementById('says').textContent";
const jobs = tab => tab(`[...${IN}.document.querySelectorAll('#jobs .job .n')].map(e=>e.textContent).join()`).catch(() => '');
const noChrome = !chrome && 'no Chrome here';

test('it answers this PC only, and nobody without the key, by whatever door', async () => {
  const b = await createBrowser({ port: 0, key: KEY, away: AWAY, dir: join(ROOT, 'none'), filmDir: join(ROOT, 'none') }), { port } = b; after(b.close); await b.post('/api/files/upload?root=app&path=talk-it-done.html', '<script>1</script>SECRETPAGE');
  for (const n of Object.values(networkInterfaces()).flat().filter(n => n.family === 'IPv4' && !n.internal)) await assert.rejects(ask(port, '/', { at: n.address }), /ECONNREFUSED/, 'not from the network');
  const outer = await ask(port, '/'); assert.equal(outer.status, 200); assert.ok(!outer.text.includes(KEY) && !outer.text.includes('SECRETPAGE'));
  assert.equal((await next(port, { tab: 'a' }, { authorization: undefined })).status, 401); for (const authorization of ['', 'Bearer ', `Bearer ${KEY}x`, KEY, `Bearer ${'j'.repeat(43)}`]) assert.equal((await next(port, { tab: 'a' }, { authorization })).status, 401, authorization);
  const own = `http://127.0.0.1:${port}`, foreign = [{ host: `evil.example:${port}` }, { host: `localhost:${port}` }, { host: 'evil.example' }, { origin: 'https://evil.example' }, { origin: 'null' }, { origin: `http://127.0.0.1:${port + 1}` }, { origin: `https://127.0.0.1:${port}` }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }];
  const good = await next(port, { tab: 'a' }); assert.equal(good.status, 200); const { src } = JSON.parse(good.text); assert.match(src, /^\/[0-9a-f]{48}\/$/); assert.match((await ask(port, src)).text, /SECRETPAGE/);
  // Even one that knew the key and the ticket
  for (const h of foreign) { assert.equal((await next(port, { tab: 'b', take: true }, h)).status, 403, JSON.stringify(h)); for (const p of ['/', src]) { const r = await ask(port, p, h); assert.deepEqual([r.status, r.text], [403, ''], JSON.stringify(h)); } }
  assert.equal((await next(port, { tab: 'b', take: true }, { origin: undefined })).status, 403);
  for (const p of ['/x', `/${'0'.repeat(48)}/`, `${src}videos/../../x.mp4`, `${src}videos/%2e%2e%2fx.mp4`, `${src}constructor/x.mp4`, `/${KEY}/`, '/next', '/api/login', '/api/commands/evalJs']) assert.equal((await ask(port, p)).status, 404, p);
  assert.equal((await ask(port, '/', { method: 'OPTIONS', origin: own, 'access-control-request-method': 'POST' })).status, 404);
  for (const r of [outer, good, await ask(port, src)]) { assert.ok(!Object.keys(r.headers).some(h => h.startsWith('access-control'))); assert.equal(r.headers['cache-control'], 'no-store'); assert.equal(r.headers['cross-origin-resource-policy'], 'same-origin'); assert.equal(r.headers['x-content-type-options'], 'nosniff'); }
  for (const r of [outer, await ask(port, src)]) { const p = r.headers['content-security-policy']; assert.match(p, /default-src 'none'.*script-src 'nonce-[0-9a-f]{32}';/); assert.doesNotMatch(p, /unsafe-eval|script-src[^;]*unsafe|https?:|\*/); assert.notEqual(p, (await ask(port, r === outer ? '/' : src)).headers['content-security-policy']); }
  assert.match(outer.headers['content-security-policy'], /frame-ancestors 'none'/);
  const other = JSON.parse((await next(port, { tab: 'b', take: true })).text).src; assert.notEqual(other, src); assert.equal((await ask(port, src)).status, 404, 'an old ticket opens nothing'); assert.equal((await next(port, { tab: 'a' })).status, 409);
});
test('the code is good for the key once: not twice, not too late, not a wrong one, and not for a foreign page', async () => {
  const codeFile = join(ROOT, 'code', 'code.json'), code = 'c'.repeat(43), b = await createBrowser({ port: 0, key: KEY, away: AWAY, codeFile }), { port } = b; after(b.close);
  const trade = (c, more = {}) => ask(port, '/key', { method: 'POST', body: typeof c === 'string' ? JSON.stringify({ code: c }) : JSON.stringify(c), origin: `http://127.0.0.1:${port}`, ...more });
  assert.equal((await trade(code)).status, 401, 'none was made'); leave(codeFile, code); assert.ok(!readFileSync(codeFile, 'utf8').includes(code));
  for (const bad of ['', 'd'.repeat(43), `${code}x`, hash(code).toString('hex'), { code: [code] }, { code: null }, null, {}]) { const r = await trade(bad); assert.deepEqual([r.status, r.text], [401, ''], JSON.stringify(bad)); }
  for (const h of [{ origin: 'https://evil.example' }, { origin: `http://127.0.0.1:${port + 1}` }, { origin: 'null' }, { origin: undefined }, { host: `evil.example:${port}` }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }]) { const r = await trade(code, h); assert.deepEqual([r.status, r.text], [403, ''], JSON.stringify(h)); }
  assert.equal((await ask(port, `/key?code=${code}`)).status, 404, 'never in an address'); assert.ok(existsSync(codeFile), 'none of these has spent it');
  const both = await Promise.all([trade(code), trade(code)]); assert.deepEqual(both.map(r => r.status).sort(), [200, 401], 'two at the same moment'); assert.deepEqual(JSON.parse(both.find(r => r.status === 200).text), { key: KEY }); assert.ok(!existsSync(codeFile)); assert.equal((await trade(code)).status, 401);
  leave(codeFile, code, Date.now() - 1); assert.equal((await trade(code)).status, 401, 'too late'); for (const broken of ['', '{}', '{"hash":"x","until":9e15}', `{"hash":"${hash(code).toString('hex')}"}`]) { writeFileSync(codeFile, broken); assert.equal((await trade(code)).status, 401, broken); }
});
test('what the PC wants done goes to the page once, in order, and not when it is late', async () => {
  let opened = 0; const b = await createBrowser({ port: 0, key: KEY, away: AWAY, opened: () => { opened++; }, dir: join(ROOT, 'none'), filmDir: join(ROOT, 'none') }), { port } = b; after(b.close);
  const run = (code, ms = 4000) => b.post('/api/commands/evalJs', JSON.stringify({ code }), '', ms).then(r => r.body.data, e => e.message), json = async r => JSON.parse((await r).text);
  assert.equal(await run('1'), AWAY, 'at once, with no page there'); await b.post('/api/files/upload?root=app&path=talk-it-done.html', 'x'); assert.equal((await json(next(port, { tab: 'a', take: true }))).do, 'page'); assert.equal(opened, 0);
  const first = run('one'), second = run('two', 300), c = await json(next(port, { tab: 'a' })); assert.equal(opened, 1); assert.deepEqual([c.do, c.code], ['run', 'one']); assert.equal(await second, AWAY);
  const waits = next(port, { tab: 'a', got: { id: c.id, data: 'yes' } }); assert.equal(await first, 'yes'); await wait(100); const third = run('three'), d = await json(waits); assert.equal(d.code, 'three', 'the late one is not done after all');
  assert.equal((await next(port, { tab: 'b', got: { id: d.id, data: 'forged' } })).status, 409); void next(port, { tab: 'a', got: { id: d.id, data: 'true' } }).catch(() => {}); assert.equal(await third, 'true');
});
test('without a broker the page offers no voice, on either assistant, and the page of the Show is as before', () => {
  for (const { id } of ASSISTANTS) { const quiet = page({}, true, id, false), show = page({}, true, id); assert.match(quiet, /VOICE=false/); assert.match(show, /VOICE=true/); assert.equal(quiet.replaceAll('VOICE=false', 'VOICE=true'), show); assert.doesNotMatch(show, /\{\{\w+\}\}/); }
});

test('one session, live in a browser: seen, followed, live again by itself, and nothing of it in the log', { skip: noChrome, timeout: 180_000 }, async t => {
  const b = await box(), c = await startChrome(b.code(), join(ROOT, 'u1'), ['--window-size=700,900']), tab = c.first; t.after(c.close);
  await until('the session', async () => await jobs(tab) === 'Zebra website');
  assert.equal(await tab('location.href'), b.address, 'the code is not in the address bar'); assert.equal(await tab("localStorage.getItem('talk-it-done')"), KEY);
  await until('her home with the cows', () => tab(`${IN}.document.body.classList.contains('cow')`)); const box1 = await tab("(()=>{const r=document.getElementById('page').getBoundingClientRect();return[r.left>=0,r.top>=0,r.right<=innerWidth+.5,r.bottom<=innerHeight+.5,Math.round(r.width/r.height*100),Math.round(Math.max(r.width/innerWidth,r.height/innerHeight)*100)]})()"); assert.deepEqual(box1, [true, true, true, true, 211, 100]);
  // one session in full, without a button and without a word that somebody hears
  await tab(`${IN}.openPage('sessions')`); await wait(900);
  const tap = sel => tab(`(()=>{const w=${IN},e=w.document.querySelector(${JSON.stringify(sel)}),r=e.getBoundingClientRect(),o={bubbles:true,isPrimary:true,pointerId:1,clientX:r.left+r.width/2,clientY:r.top+r.height/2};e.dispatchEvent(new w.PointerEvent('pointerdown',o));e.dispatchEvent(new w.PointerEvent('pointerup',o))})()`);
  await tap('.job'); await until('its last answer', async () => /giraffe has its spots/.test(await tab(`${IN}.document.getElementById('flow').innerText`)));
  assert.deepEqual(await tab(`(()=>{const d=${IN}.document;return[d.querySelectorAll('.do').length,d.getElementById('sName').textContent,/You asked\\s+Paint the giraffe/.test(d.getElementById('flow').innerText),d.getElementById('note').textContent]})()`), [0, 'Zebra website', true, 'No voice yet, so you can only look']);
  assert.doesNotMatch(await tab(`${IN}.document.body.innerText`), /computer|say[: ]"|listening/i); await tap('#sBack');
  // what changes at the PC comes by itself
  b.session('Zebra shop', { status: 'busy' }); await until('the new name', async () => await jobs(tab) === 'Zebra shop');
  // it is at work now, so a cow of its own stands at the fence, and its picture is really there; the rules of the page have held nothing back
  await until('its cow', () => tab(`(async()=>{const w=${IN},d=w.document,u=/url\\("?(.+?)"?\\)/.exec(getComputedStyle(d.getElementById('herd')).getPropertyValue('--herd'));if(!u||!d.querySelector('#herd i'))return false;return new Promise(r=>{const i=new w.Image();i.onload=()=>r(i.width>0);i.onerror=()=>r(false);i.src=u[1]})})()`));
  assert.deepEqual(await tab(`new Promise(r=>{const w=${IN},o=new w.ReportingObserver(l=>r(l.map(x=>x.body.effectiveDirective+' '+String(x.body.blockedURL).slice(0,60))),{types:['csp-violation'],buffered:true});o.observe();setTimeout(()=>r([]),500)})`), []);
  // the other assistant, from the settings: a new page in the same tab
  await tap('#cog'); await wait(700); await tap('#rWho'); await wait(700); await tap('#list .who:last-child'); await until('Line Rachel', () => tab(`${IN}.assistant==='line'&&!!${IN}.fed`).catch(() => false));
  await tab(`${IN}.openPage('sessions')`); await until('the session with her', async () => /Zebra shop/.test(await tab(`${IN}.document.body.innerText`))); assert.match(await tab(`${IN}.document.body.innerText`), /No voice yet, so you can only look/); assert.doesNotMatch(await tab(`${IN}.document.body.innerText`), /computer/i);
  // the program goes away and comes back, and the page with it
  // The old page still stands there when the words are gone, and is loaded anew only then: it is marked, so that nobody takes it for the new one
  await tab(`${IN}.before=true`); await b.screen.stop(); await until('it says so', () => tab(`${SAYS}.includes('does not answer')`)); b.start('screen'); await until('live again, in a new page', () => tab(`!${SAYS}&&!${IN}.before&&!!${IN}.fed&&typeof ${IN}.openPage==='function'`).catch(() => false));
  b.session('Zebra again'); await tab(`${IN}.openPage('sessions')`); await until('and it follows', async () => /Zebra again/.test(await tab(`${IN}.document.body.innerText`)), 45_000);
  // a tab that slept: frozen by Chrome, and awake again
  await tab.send('Page.enable'); await tab.send('Page.setWebLifecycleState', { state: 'frozen' }); await wait(6000); b.session('Zebra awake'); await wait(1000); await tab.send('Page.setWebLifecycleState', { state: 'active' }); await until('awake', async () => /Zebra awake/.test(await tab(`${IN}.document.body.innerText`)), 45_000);
  // a second tab takes it over without the key in its address, and the first one says so
  const two = await c.open(b.address); await until('the second tab', () => two(`!!${IN}.fed`).catch(() => false)); await until('the first one says it', () => tab(`${SAYS}.includes('another tab')`));
  // the used address once more, as out of the history: this browser goes on with its key, and one without it gets nothing
  const three = await c.open(`${b.address}#code=${'c'.repeat(43)}`); await until('a used code where the key is known', () => three(`!!${IN}.fed`).catch(() => false)); await three(`localStorage.clear(),location.hash='code=${'c'.repeat(43)}'`); await until('a used code alone', () => three(`${SAYS}.includes('used already')&&${IN}.location.href==='about:blank'`).catch(() => false));
  await two('localStorage.clear(),location.reload()'); await until('without the key it shows nothing', () => two(`${SAYS}.includes('has no key')&&${IN}.location.href==='about:blank'`).catch(() => false));
  const states = readdirSync(b.at('.local/state/talk-it-done/voice')); assert.deepEqual(states, [], 'no session was ever spoken to');
  assert.match(b.log(), /no voice yet/); assert.doesNotMatch(b.log(), /Zebra|giraffe|k{43}|11111111/i);
});

test('other web pages in the same browser can neither read it nor send to it', { skip: noChrome, timeout: 120_000 }, async t => {
  const b = await box(), c = await startChrome(b.code(), join(ROOT, 'u2'), ['--host-resolver-rules=MAP *.example 127.0.0.1', '--disable-popup-blocking']); t.after(c.close); await until('the page', () => c.first(`!!${IN}.fed`).catch(() => false));
  const src = await c.first(`${IN}.location.href`); assert.match(src, /\/[0-9a-f]{48}\/$/);
  const evil = createServer((q, a) => { a.writeHead(200, { 'Content-Type': 'text/html' }); a.end('<!doctype html><title>evil</title><body>evil'); }); await new Promise(r => evil.listen(0, '127.0.0.1', r)); t.after(() => evil.close()); const { port } = evil.address();
  // Handed the key and the ticket, which it could not know: they do not help it
  const attack = (home, inner) => `(async()=>{const out={},load=(tag,set)=>new Promise(r=>{const e=document.createElement(tag);e.onload=()=>r('loaded');e.onerror=()=>r('refused');setTimeout(()=>r('nothing'),4000);set(e);document.body.append(e)}),get=async(u,o)=>{try{const r=await fetch(u,{signal:AbortSignal.timeout(5000),...o});return r.type+' '+r.status+' '+(await r.text()).length}catch{return'refused'}};
    const body=JSON.stringify({tab:'evil',take:true}),auth={authorization:'Bearer ${KEY}'};
    out.read=await get('${home}');out.inner=await get('${inner}');out.blind=await get('${inner}',{mode:'no-cors'});out.send=await get('${home}next',{method:'POST',headers:auth,body});out.sendBlind=await get('${home}next',{method:'POST',mode:'no-cors',body});
    out.script=await load('script',e=>{e.src='${inner}'});out.image=await load('img',e=>{e.src='${inner}videos/a.jpg'});
    for(const [k,u] of [['frame','${home}'],['innerFrame','${inner}']]){const f=document.createElement('iframe');f.src=u;document.body.append(f);await new Promise(r=>{f.onload=r;setTimeout(r,3000)});let t;try{t=f.contentDocument?.body?.innerText||'empty'}catch{t='closed'}out[k]=t}
    const w=open('${home}');await new Promise(r=>setTimeout(r,1500));let t;try{t=w?w.document.body.innerText||'empty':'no window'}catch{t='closed'}out.window=t;return out})()`;
  for (const from of [`http://evil.example:${port}/`, `http://127.0.0.1:${port}/`]) {      // another site; and another program on this PC, which is the same site to a browser
    const tab = await c.open(from); await until('evil', () => tab("document.title==='evil'").catch(() => false)); const got = await tab(attack(b.address, src));
    for (const k of ['read', 'inner', 'send']) assert.equal(got[k], 'refused', `${from} ${k}`); for (const k of ['blind', 'sendBlind']) assert.match(got[k], /^(refused|opaque 0 0)$/, `${from} ${k}`); for (const k of ['script', 'image']) assert.equal(got[k], 'refused', `${from} ${k}`); for (const k of ['frame', 'innerFrame', 'window']) assert.match(got[k], /^(closed|empty|no window)$/, `${from} ${k}`);
    b.code(); assert.equal(await tab(`fetch('${b.address}key',{method:'POST',body:'{"code":"${'c'.repeat(43)}"}'}).then(r=>r.text(),()=>'refused')`), 'refused'); await tab(`fetch('${b.address}key',{method:'POST',mode:'no-cors',body:'{"code":"${'c'.repeat(43)}"}'}).catch(()=>0)`); assert.ok(existsSync(b.at('.local/state/talk-it-done/screen/code.json')), 'nor can it trade or spend a code');
    assert.equal(await tab('document.cookie'), '', 'there is no cookie that would go to another program on this PC');
  }
  // A name of their own that points to this PC: their page is then the same origin as what it asks for, and the Host gives it away
  const bound = await c.open(`http://evil.example:${b.port}/`); await wait(800); assert.match(await bound('document.body.innerText'), /HTTP ERROR 403/);
  // The page itself allows no foreign script, no way out, and no text as a program
  assert.deepEqual(await c.first(`(async()=>{const w=${IN},d=w.document,o=[];const s=d.createElement('script');s.textContent='window.bad=1';d.body.append(s);o.push(w.bad===undefined);const i=d.createElement('div');i.innerHTML='<img src=x onerror="window.bad=1">';d.body.append(i);await new Promise(r=>setTimeout(r,300));o.push(w.bad===undefined);try{w.eval('1');o.push(false)}catch{o.push(true)}o.push(await w.fetch('/').then(()=>false,()=>true));return o})()`), [true, true, true, true]);
  // and all the while the real one stayed in use. The same request is taken from its own page: it was the page that was refused, not the request
  assert.equal(await c.first(SAYS), ''); b.session('Zebra still'); await until('still live', async () => await jobs(c.first) === 'Zebra still', 45_000);
  assert.equal(await c.first(`fetch('/next',{method:'POST',headers:{authorization:'Bearer ${KEY}'},body:JSON.stringify({tab:'x'})}).then(r=>r.status)`), 409);
});

test('films and pictures come in pieces from where they lie, and are never copied or deleted', { timeout: 30_000 }, async () => {
  const dir = join(ROOT, 'shelf'), filmDir = join(ROOT, 'films'); for (const d of [dir, filmDir]) mkdirSync(d); writeFileSync(join(dir, 'a-1.mp4'), '0123456789'); writeFileSync(join(dir, 'a-1.jpg'), 'pic'); writeFileSync(join(dir, 'list.json'), '[]');
  const b = await createBrowser({ port: 0, key: KEY, away: AWAY, dir, filmDir }), { port } = b; after(b.close); await b.post('/api/files/upload?root=app&path=talk-it-done.html', 'x'); const { src } = JSON.parse((await next(port, { tab: 'a' })).text), list = async path => (await b.post('/api/commands/fileList', JSON.stringify({ path }))).body.data;
  // without films of the user's own: the small ones of the demo, from this repo. With a whole home of their own: that one
  const small = readFileSync(join(REPO, 'examples/films/cow/dayginger.mp4')); assert.deepEqual((await list('cow')).map(f => f.name).sort(), ['dayginger.mp4', 'eveningginger.mp4', 'nightginger.mp4']); assert.deepEqual(readdirSync(filmDir), [], 'and nothing is copied');
  mkdirSync(join(filmDir, 'cow')); for (const l of ['day', 'evening']) writeFileSync(join(filmDir, 'cow', `${l}black.mp4`), small); assert.ok(!(await list('cow')).some(f => /black/.test(f.name)), 'half a home is none'); writeFileSync(join(filmDir, 'cow/nightblack.mp4'), small); assert.deepEqual((await list('cow')).map(f => f.name), ['dayblack.mp4', 'eveningblack.mp4', 'nightblack.mp4']); rmSync(join(filmDir, 'cow'), { recursive: true });
  assert.deepEqual(await list('videos'), [{ name: 'a-1.jpg', size: 3 }, { name: 'a-1.mp4', size: 10 }]); assert.ok((await list('cow')).some(f => f.name === 'dayginger.mp4')); assert.deepEqual(await list('../..'), []);
  const r = await ask(port, `${src}videos/a-1.mp4`, { range: 'bytes=2-4' }); assert.deepEqual([r.status, r.text, r.headers['content-range']], [206, '234', 'bytes 2-4/10']); assert.equal((await ask(port, `${src}videos/a-1.mp4`, { range: 'bytes=99-' })).status, 416); assert.equal((await ask(port, `${src}cow/dayginger.mp4?${small.length}`)).status, 200, 'as her page asks for it'); assert.equal((await ask(port, `${src}videos/list.json`)).status, 404);
  await b.post('/api/commands/fileDelete', JSON.stringify({ path: 'videos/a-1.mp4' })); await b.post('/api/files/upload?root=app&path=videos/a-1.mp4', 'other'); assert.equal(readFileSync(join(dir, 'a-1.mp4'), 'utf8'), '0123456789');
});

test('with a broker as well the page is that of the Show, and no broker and no browser is refused as before', async () => {
  const b = await box({ broker: 'mqtt://127.0.0.1:9' }), { src } = JSON.parse((await next(b.port, { tab: 'a' })).text), { text } = await ask(b.port, src); assert.match(text, /VOICE=true/); assert.match(text, /Say: Computer/); assert.doesNotMatch(b.log(), /no voice yet/);
  b.put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64), mqtt: { url: null } }); rmSync(b.at('.config/talk-it-done/screen.json')); const m = b.start('main'); await until('its end', () => m.p.exitCode !== null); assert.equal(m.p.exitCode, 78);
  for (const bad of [{ port: 4546 }, { port: 'x', key: KEY }, { port: 4546, key: 'short' }]) { b.put('.config/talk-it-done/screen.json', { browser: bad }); const s = b.start('screen'); await until('its end', () => s.p.exitCode !== null); assert.equal(s.p.exitCode, 78, JSON.stringify(bad)); }
});

// scripts/screen, with a systemctl that starts the two programs for real
test('scripts/screen: set up, again, at another port, with its mode, and taken away without a trace', { timeout: 110_000 }, async () => {
  const home = join(ROOT, 'scripts'), at = (...p) => join(home, ...p), port = await freePort(), port2 = await freePort(); for (const d of ['bin', '.claude/sessions']) mkdirSync(at(d), { recursive: true });
  const stand = { npm: '', tmux: '', python3: '', claude: 'echo "2.1.358 (Claude Code)"', systemctl: `echo "$*" >> "$HOME/calls"; cd "$HOME"
stop() { [ -e "$1.pid" ] && { kill $(cat "$1.pid"); rm "$1.pid"; }; true; }
case "$*" in *" show talk-it-done.service"*) printf 'LoadState=loaded\\nActiveState=active\\nSubState=running\\n';; *is-active*) [ -e "\${@: -1}.pid" ];; *" restart "*|*" stop "*|*disable*) stop "\${@: -1}"; [ -e no-start ] || case "$*" in *restart*) u="\${@: -1}"; eval "setsid $(sed -n 's/^ExecStart=//p' .config/systemd/user/$u) >> log 2>&1 &"; echo $! > "$u.pid";; esac;; *) true;; esac` };
  for (const [n, text] of Object.entries(stand)) { writeFileSync(at('bin', n), `#!/bin/bash\n${text}\n`); chmodSync(at('bin', n), 0o755); }
  const run = (name, ...args) => new Promise(r => { const p = spawn(join(REPO, 'scripts', name), args, { env: { HOME: home, PATH: `${at('bin')}:${dirname(process.execPath)}:/usr/bin:/bin` } }); let text = ''; for (const o of [p.stdout, p.stderr]) o.on('data', d => { text += d; }); p.on('exit', code => r({ code, text })); }), conf = () => JSON.parse(readFileSync(at('.config/talk-it-done/screen.json'), 'utf8'));
  after(async () => { writeFileSync(at('no-start'), ''); for (const u of ['talk-it-done-screen', 'talk-it-done']) await new Promise(r => spawn(at('bin/systemctl'), ['--user', 'stop', `${u}.service`], { env: { HOME: home, PATH: '/usr/bin:/bin' } }).on('exit', r)); });
  const early = await run('screen', '--port', String(port)); assert.equal(early.code, 1); assert.match(early.text, /run .*install first/); const install = await run('install'); assert.equal(install.code, 0, install.text); assert.match(install.text, /scripts\/screen shows your sessions/);
  const one = await run('screen', '--port', String(port)); assert.equal(one.code, 0, one.text); const { key } = conf().browser; assert.match(key, /^[\w-]{43}$/); const code = new RegExp(`http://127.0.0.1:${port}/#code=([\\w-]{43})\\n`).exec(one.text)[1], codeFile = at('.local/state/talk-it-done/screen/code.json'); assert.ok(!one.text.includes(key), 'the key is not in the terminal'); assert.ok(!readFileSync(codeFile, 'utf8').includes(code)); assert.equal(statSync(codeFile).mode & 0o777, 0o600);
  const trade = c => ask(port, '/key', { method: 'POST', body: JSON.stringify({ code: c }), origin: `http://127.0.0.1:${port}` }); assert.equal(JSON.parse((await trade(code)).text).key, key); assert.equal((await trade(code)).status, 401); assert.match(one.text, /You can type to a session there.*Mode: Conversation only\. A session may read and answer, and change nothing[^]*until you type something in the terminal of that session/); assert.deepEqual(conf().browser, { port, key, typing: true, mode: 'conversation' }); assert.equal(statSync(at('.config/talk-it-done/screen.json')).mode & 0o777, 0o600);
  assert.match(readFileSync(at('calls'), 'utf8'), /enable --quiet talk-it-done-screen.service/); assert.ok(!readFileSync(at('.config/systemd/user/talk-it-done-screen.service'), 'utf8').includes(key), 'the key is in no command line');
  const again = await run('screen'); assert.equal(again.code, 0, again.text); assert.ok(/#code=/.test(again.text) && !again.text.includes(code), 'a new code each time'); assert.deepEqual(conf().browser, { port, key, typing: true, mode: 'conversation' }); await until('its report', () => existsSync(at('.local/state/talk-it-done/status.json')));
  const doctor = await run('doctor'); assert.match(doctor.text, new RegExp(`PASS  the page in the browser's port is open: 127.0.0.1 port ${port}`)); assert.ok(!doctor.text.includes(key)); assert.match(doctor.text, /PASS  the service is running/); assert.match(doctor.text, /WAIT  no voice yet: there is no broker/); assert.doesNotMatch(doctor.text, /not logged in to the broker|MISSING/); assert.match(doctor.text, /not set up, needed for voice  Home Assistant/);
  // The mode and the off switch are in the terminal only, and stay as they are when it is run again
  assert.match(doctor.text, /can be typed on: Conversation only/); const act = await run('screen', '--mode', 'act'); assert.equal(act.code, 0, act.text); assert.match(act.text, /Mode: Acts without a yes.*usual commands.*wait for your Yes.*a net with holes/); assert.equal(conf().browser.mode, 'act'); await run('screen'); assert.equal(conf().browser.mode, 'act');
  for (const bad of [['--mode', 'bypass'], ['--mode', 'constructor'], ['--typing', 'maybe']]) { const r = await run('screen', ...bad); assert.equal(r.code, 1, bad.join()); assert.equal(conf().browser.mode, 'act'); }
  const record = at('.local/state/talk-it-done/voice/11111111-0000-4000-8000-000000000000.json'), acts = () => writeFileSync(record, JSON.stringify({ id: 'a1b2c3d4e5f60718', mode: 'act', typed: true })), now4 = () => JSON.parse(readFileSync(record, 'utf8')).mode; acts();
  const mute = await run('screen', '--typing', 'off'); assert.match(mute.text, /Typing is off: the page only shows/); assert.equal(conf().browser.typing, false); await until('what a typed request left behind may only read', () => now4() === 'conversation'); assert.match((await run('screen')).text, /Typing is off/, 'and stays off'); assert.match((await run('doctor')).text, /typing is off/); await run('screen', '--typing', 'on', '--mode', 'conversation');
  writeFileSync(at('.config/talk-it-done/show.json'), '{"address":"127.0.0.1"}'); assert.match((await run('doctor')).text, /MISSING  Home Assistant/, 'with a Show it is missed'); rmSync(at('.config/talk-it-done/show.json'));
  assert.equal((await run('screen', '--port', String(port2))).code, 0); assert.deepEqual(conf().browser, { port: port2, key, typing: true, mode: 'conversation' }); assert.equal((await run('screen', '--port', '80')).code, 1);
  const busy = createServer(); await new Promise(r => busy.listen(port, '127.0.0.1', r)); const taken = await run('screen', '--port', String(port)); await new Promise(r => busy.close(r)); assert.equal(taken.code, 1); assert.match(taken.text, /is taken by another program/); assert.equal(conf().browser.port, port2);
  assert.equal((await run('install')).code, 0); assert.deepEqual(conf().browser, { port: port2, key, typing: true, mode: 'conversation' }, 'an update keeps it'); acts();
  const off = await run('screen', '--remove'); assert.equal(off.code, 0, off.text); assert.equal(now4(), 'conversation', 'nor does anything act after it is gone'); assert.ok(!existsSync(codeFile)); assert.ok(!existsSync(at('.config/talk-it-done/screen.json')) && !existsSync(at('.config/systemd/user/talk-it-done-screen.service'))); await until('nobody answers', () => ask(port2, '/').then(() => false, () => true)); assert.match((await run('screen', '--remove')).text, /There is no page/);
  // beside a Show: its address and password stay, and it has the page again
  const show = { everyMinutes: 5, url: 'http://192.0.2.20:2324', password: 'hunter2' }; writeFileSync(at('.config/talk-it-done/screen.json'), JSON.stringify(show)); writeFileSync(at('.config/talk-it-done/show.json'), '{"address":"192.0.2.20"}');
  const both = await run('screen', '--port', String(port)); assert.match(both.text, /rests on your Echo Show/); assert.doesNotMatch(both.text, /hunter2/); await run('screen', '--remove'); assert.deepEqual(conf(), show); assert.ok(existsSync(at('.config/systemd/user/talk-it-done-screen.service')));
  // Beside Home Assistant, whose mode may be one that acts, typing waits until it is asked for, also when it was on before
  rmSync(at('.config/talk-it-done/show.json')); rmSync(at('.config/talk-it-done/screen.json')); await run('screen', '--port', String(port)); const plain = readFileSync(at('.config/talk-it-done/config.json'), 'utf8'), opens = async () => { const r = await run('screen'); assert.equal(r.code, 0, r.text); await wait(1500); let is; await until('its door', async () => { is = await ask(port, '/say', { method: 'POST', body: '{}', authorization: `Bearer ${conf().browser.key}`, origin: `http://127.0.0.1:${port}` }).then(r => r.status, () => 0); return is; }); return is !== 404; }; assert.equal(await opens(), true);
  writeFileSync(at('.config/talk-it-done/config.json'), JSON.stringify({ ...JSON.parse(plain), mqtt: { url: 'mqtt://127.0.0.1:9', username: 'u', password: 'p' } })); const beside = await run('screen'); assert.equal(beside.code, 0, beside.text); assert.match(beside.text, /Typing is off\. With Home Assistant.*--typing on changes that/); assert.equal(await opens(), false);
  assert.match((await run('screen', '--typing', 'on')).text, /You can type to a session there.*dashboard of Home Assistant/); assert.equal(await opens(), true, 'and stays on'); assert.match((await run('screen', '--typing', 'off')).text, /Typing is off/); assert.equal(await opens(), false); writeFileSync(at('.config/talk-it-done/config.json'), plain);
  await run('screen', '--port', String(port)); const gone = await run('uninstall', '--purge'); assert.equal(gone.code, 0, gone.text); assert.match(gone.text, /took the page in the browser away/); assert.ok(!existsSync(at('.config/systemd/user/talk-it-done-screen.service'))); await until('nobody answers', () => ask(port, '/').then(() => false, () => true));
  assert.ok(!readFileSync(at('log'), 'utf8').includes(key));
});
