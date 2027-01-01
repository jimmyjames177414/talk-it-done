// The table in docs/what-it-needs.md is the one doctor checks (scripts/reads.mjs), the settings have their defaults, and the demo needs nothing
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { PAUSES } from '../service/src/media.mjs';
import { READS, table } from '../scripts/reads.mjs';
import { chrome, inChrome, startChrome } from './chrome.mjs';
import { DEFAULTS, settings } from '../service/src/settings.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'talk-r-')), REPO = resolve(import.meta.dirname, '..'); after(() => rmSync(ROOT, { recursive: true, force: true }));
const run = (script, ...a) => { const r = spawnSync(process.execPath, [join(REPO, 'scripts', `${script}.mjs`), ...a], { encoding: 'utf8', env: { HOME: ROOT, PATH: `${dirname(process.execPath)}:/usr/bin:/bin` } }); return { code: r.status, text: r.stdout + r.stderr }; };

test('docs/what-it-needs.md has the same table, and doctor says each line of it', () => {
  assert.ok(readFileSync(join(REPO, 'docs/what-it-needs.md'), 'utf8').includes(table()), 'node -e "import(\'./scripts/reads.mjs\').then(m => console.log(m.table()))" prints it');
  const { text, code } = run('doctor'); assert.equal(code, 1); for (const r of READS) assert.ok(text.includes(`${r.needed ? 'MISSING' : 'not set'}  ${r.data}: `) || r.data.startsWith('tmux') || PAUSES && r.data.startsWith('How many programs'), r.data); assert.doesNotMatch(text, /undefined|\bnull\b/);
});
test('every link in the texts leads to a file that is there', () => {
  const texts = ['README.md', 'TROUBLESHOOTING.md', 'LICENSE-DRAWINGS.md', ...readdirSync(join(REPO, 'docs')).filter(f => f.endsWith('.md')).map(f => `docs/${f}`), 'service/speech/VOICES.md'];
  for (const f of texts) for (const [, to] of readFileSync(join(REPO, f), 'utf8').matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) assert.ok(existsSync(join(REPO, dirname(f), to)), `${f}: ${to}`);
});
test('settings: a default for each, and what cannot be right becomes the default', () => {
  assert.deepEqual(settings(), { wakeWord: 'computer', wakeWords: DEFAULTS.wakeWords, notify: 'all', quietHours: null, hours: { from: '07:00', to: '23:00' } });
  for (const bad of [{ wakeWord: '<b>' }, { wakeWord: 7 }, { wakeWords: ['x"'] }, { hours: { from: '23:00', to: '07:00' } }, { hours: { from: '7', to: '23:00' } }, null]) assert.deepEqual(settings(bad), settings(), JSON.stringify(bad));
  const s = settings({ wakeWord: 'Jarvis', hours: { from: '06:30', to: '22:00' } }); assert.equal(s.wakeWord, 'jarvis'); assert.ok(s.wakeWords.includes('jarvis') && s.wakeWords.includes('alexa')); assert.equal(s.hours.from, '06:30');
});
test('scripts/settings changes config.json and says so, and leaves the rest of it alone', () => {
  assert.match(run('settings', '--wake-word', 'alexa').text, /run .*install first/); const dir = join(ROOT, '.config/talk-it-done'), file = join(dir, 'config.json'), read = () => JSON.parse(readFileSync(file, 'utf8')); mkdirSync(dir, { recursive: true }); writeFileSync(file, '{"secret":"SECRET","mqtt":{}}');
  const r = run('settings', '--wake-word', 'Alexa', '--hours', '06:00-22:30', '--alias', 'site=menu'); assert.equal(r.code, 0, r.text); assert.deepEqual(read(), { secret: 'SECRET', mqtt: {}, wakeWord: 'alexa', hours: { from: '06:00', to: '22:30' }, aliases: { site: 'menu' } }); assert.doesNotMatch(r.text, /SECRET/);
  for (const bad of [['--wake-word', '<x>'], ['--hours', '9-5'], ['--alias', 'x'], ['--notifications', 'loud'], ['--quiet-hours', '22:00'], ['--quiet-hours', '9-7']]) { const was = read(); assert.equal(run('settings', ...bad).code, 1); assert.deepEqual(read(), was); }
});
test('the demo: its pages for this PC only, whole in themselves, and also as files', { timeout: 90_000 }, async () => {
  const free = createServer(); await new Promise(r => free.listen(0, '127.0.0.1', r)); const { port } = free.address(); await new Promise(r => free.close(r));
  const p = spawn(process.execPath, [join(REPO, 'scripts/demo.mjs'), '--port', String(port)], { env: { HOME: ROOT, PATH: process.env.PATH } }); after(() => p.kill()); await new Promise(r => p.stdout.once('data', r));
  const ask = (path, host = `127.0.0.1:${port}`, more = {}) => new Promise(r => get({ host: '127.0.0.1', port, path, headers: { host, ...more } }, a => { let t = ''; a.on('data', d => { t += d; }).on('end', () => r([a.statusCode, t])); }));
  for (const f of ['/', ...ASSISTANTS.map(a => `/${a.id}.html`)]) { const [code, text] = await ask(f); assert.equal(code, 200); assert.doesNotMatch(text, /\{\{\w+\}\}/); assert.doesNotMatch(text, /(?:src|href)="https?:/); } assert.equal((await ask('/x'))[0], 404); assert.equal((await ask('/', 'evil.example'))[0], 404);
  for (const l of ['day', 'evening', 'night']) assert.equal((await ask(`/cow/${l}ginger.mp4?7`))[0], 200, `${l}: a small film of her home comes with the demo`); const [code, piece] = await ask('/cow/dayginger.mp4', undefined, { range: 'bytes=4-7' }); assert.deepEqual([code, piece], [206, 'ftyp']);
  assert.equal((await ask('/cow/dayginger.mp4', undefined, { range: 'bytes=999999999-' }))[0], 416); for (const no of ['/cow/../demo.mjs', '/cow/', '/constructor']) assert.equal((await ask(no))[0], 404, no); assert.equal((await ask('/cow/dayginger.mp4', 'evil.example'))[0], 404);
  const out = join(ROOT, 'pages'); assert.equal(run('demo', '--write', out).code, 0); assert.deepEqual(readdirSync(out).sort(), ['cow', 'demo.html', ...ASSISTANTS.map(a => `${a.id}.html`)].sort());
});
test('the demo in every window: what lies below the page is in sight and can be pressed', { skip: !chrome && 'no Chrome here', timeout: 90_000 }, async t => {
  const out = join(ROOT, 'narrow'); assert.equal(run('demo', '--write', out).code, 0); const c = await startChrome(join(out, 'demo.html'), join(ROOT, 'n'), ['--allow-file-access-from-files']), tab = c.first, pause = ms => new Promise(r => setTimeout(r, ms)); t.after(c.close);
  const ready = async (find, what) => { for (let i = 0; i < 200; i++) { if (await tab(find).catch(() => false)) return; await pause(50); } throw new Error(`timed out: ${what}`); };
  for (const [width, height] of [[1200, 800], [700, 900], [390, 844]]) for (const [go, find] of [['talk', "[document.querySelector('#talk .hold')]"], ['question', "[...document.querySelectorAll('#type .qo'),document.querySelector('#talk .hold')]"]]) {
    await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }); await tab.send('Page.navigate', { url: `file://${join(out, 'demo.html')}?do=${go}` }); await ready(`!document.getElementById('talk').hidden&&${find}.length>${go === 'question' ? 3 : 0}`, `${go} ${width}`); await pause(700);
    const got = await tab(`[document.documentElement.scrollWidth<=innerWidth,...${find}.map(e=>{const r=e.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.left>=0&&r.right<=innerWidth&&e.contains(at)})]`); assert.ok(got.every(Boolean), `${go} ${width}: ${got}`);
  }
});
test('the demo: every button does something, and none breaks the page', { skip: !chrome && 'no Chrome here', timeout: 90_000 }, async () => {
  const out = join(ROOT, 'buttons'); assert.equal(run('demo', '--write', out).code, 0);
  const got = await inChrome(join(out, 'demo.html'), join(ROOT, 'u'), "document.getElementById('page')?.contentWindow?.poll!==undefined", `async()=>{
    const wrong=[],o={},wait=ms=>new Promise(r=>setTimeout(r,ms)),F=document.getElementById('page'),press=t=>{const b=[...document.querySelectorAll('#ways button')].find(b=>b.textContent===t);if(!b)throw new Error('no button '+t);b.click()},at=()=>JSON.parse(F.contentWindow.poll()).page;
    console.error=e=>wrong.push(String(e));await wait(800);o.above=document.getElementById('ways').getBoundingClientRect().bottom<=document.getElementById('show').getBoundingClientRect().top;
    for(let i=0;i<100&&!F.contentDocument.body.classList.contains('cow');i++)await wait(100);const cows=()=>[...F.contentDocument.querySelectorAll('#herd i')].filter(e=>!e.gone).length;o.herd=[cows()];press('A full pasture');await wait(300);o.herd.push(cows());press('A full pasture');await wait(300);o.herd.push(cows());
    press('Agents');await wait(900);o.agents=at();press('Sessions');await wait(900);o.sessions=at();press('Little stories');for(let i=0;i<100&&!F.contentDocument.getElementById('round')?.textContent;i++)await wait(100);o.story=/^1 of \\d+$/.test(F.contentDocument.getElementById('round')?.textContent);
    for(const b of [...document.querySelectorAll('#ways button')]){b.click();await wait(500)}return{...o,wrong}}`, ['--allow-file-access-from-files', '--window-size=1280,900']);
  assert.deepEqual(got, { above: true, herd: [3, 12, 3], agents: 'agents', sessions: 'sessions', story: true, wrong: [] });
});
