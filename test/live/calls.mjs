// It calls you, and "What did I miss?", for real: the two programs, a Chrome and two throwaway sessions (Haiku). One finishes, the other stands at a permission prompt. About a minute.
// node test/live/calls.mjs    It prints where its pictures lie
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { hash } from '../../service/src/browser.mjs';
import { startChrome } from '../chrome.mjs';
import { ROOT, check, hookSettings, run, sleep, start, until } from './harness.mjs';

// A home of its own, in which only the two throwaway sessions are there
mkdirSync(ROOT, { recursive: true, mode: 0o700 });
const home = mkdtempSync(join(ROOT, 'calls-')), at = (...p) => join(home, ...p), state = at('.local/state/talk-it-done'), KEY = 'k'.repeat(43), CODE = 'c'.repeat(43), kids = [];
const put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true, mode: 0o700 }); writeFileSync(at(p), JSON.stringify(d), { mode: 0o600 }); };
const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const up = () => new Promise(r => request({ port, host: '127.0.0.1' }, a => { a.resume(); r(a.statusCode === 200); }).on('error', () => r(false)).end());
put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64) }); put('.config/talk-it-done/screen.json', { browser: { port, key: KEY, typing: true, mode: 'conversation' } }); mkdirSync(at('pictures')); writeFileSync(at('blank.html'), '');
let chrome, asks, log = '';
const program = n => { const p = spawn(process.execPath, [resolve(import.meta.dirname, `../../service/src/${n}.mjs`)], { env: { HOME: home, PATH: process.env.PATH } }); kids.push(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); };
// What the page shows as a notification is written down, and whether Chrome said that it stands there
const SPY = "if(top===window){window.shown=[];window.tones=[];const N=Notification,W=function(title,o){const x=new N(title,o),r={title,body:o.body,stands:false,open:true};shown.push(r);x.addEventListener('show',()=>{r.stands=true});const c=x.close.bind(x);x.close=()=>{r.open=false;c()};return x};Object.defineProperty(W,'permission',{get:()=>N.permission});W.requestPermission=()=>N.requestPermission();window.Notification=W;const s=OscillatorNode.prototype.start;OscillatorNode.prototype.start=function(t){tones.push(this.frequency.value);return s.call(this,t)}}";

try { await run('calls-done', { state }, async s => {
  asks = await start('calls-asks', { state, mode: 'default' }); const real = join(homedir(), '.claude'), menu = s.name, other = asks.name;
  mkdirSync(at('.claude/sessions'), { recursive: true }); symlinkSync(join(real, 'projects'), at('.claude/projects')); put('.claude/settings.json', { hooks: hookSettings() });
  for (const x of [s, asks]) for (const f of readdirSync(join(real, 'sessions'))) if (f.startsWith(`${x.reg().pid}.`)) symlinkSync(join(real, 'sessions', f), at('.claude/sessions', f));
  program('screen'); await until('the page', up); await until('its folder', () => existsSync(join(state, 'screen'))); program('main'); await until('its report', () => existsSync(join(state, 'status.json'))); await sleep(2500);
  writeFileSync(join(state, 'screen/code.json'), JSON.stringify({ hash: hash(CODE).toString('hex'), until: Date.now() + 60_000 }));
  chrome = await startChrome(at('blank.html'), at('chrome'), ['--window-size=1200,900']); const tab = chrome.first, IN = "document.getElementById('page').contentWindow", FIELD = "document.querySelector('#type textarea')";
  await tab.send('Page.enable'); await tab.send('Browser.grantPermissions', { origin: `http://127.0.0.1:${port}`, permissions: ['notifications'] }); await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: SPY }); await tab.send('Page.navigate', { url: `http://127.0.0.1:${port}/#code=${CODE}` });
  await until('the page with the session', () => tab(`!!${IN}.fed&&${IN}.showOne('${s.id}')`).catch(() => false), 30_000); await until('the field', () => tab("!document.getElementById('type').hidden"));
  const click = async find => { const [x, y] = await tab(`(()=>{const r=(${find}).getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const picture = async name => writeFileSync(at('pictures', `${name}.png`), Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')), shown = () => tab('shown');
  await click("document.querySelectorAll('#bar button')[1]"); await click("document.querySelector('.over .main')"); await sleep(500); await picture('1-switched-on'); await tab("document.querySelector('.over').close()");

  // One is asked on the page and finishes. The other one gets its request in its terminal, and stands there before a question of Claude Code
  await tab(`${FIELD}.focus()`); await tab.send('Input.insertText', { text: 'What is the secret word in notes.txt? Answer in one short sentence.' }); await click("document.querySelector('#type .go')");
  // Somebody else has the PC now: another tab is in front
  const front = await chrome.open('about:blank'); await front.send('Page.bringToFront'); check('the page is a tab behind another one', await tab('document.hidden'));
  await asks.type('Use the Bash tool to run exactly: touch made.txt'); await until('its question', () => asks.asking(), 60_000);
  const need = await until('"needs you"', async () => (await shown()).find(n => /needs you/.test(n.title)), 20_000), done = await until('"done"', async () => (await shown()).find(n => /is done/.test(n.title)), 60_000); for (const n of [need, done]) console.log(`      ${n.title} | ${n.body}`);
  const say = n => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); check('it calls for the one that waits, by name, and says what it wants', need.title.startsWith(say(other)) && /run a command/.test(need.body), JSON.stringify(need)); check('it calls for the one that is done, by name, with its answer', done.title.startsWith(say(menu)) && /marmalade/i.test(done.body), JSON.stringify(done));
  check('Chrome says that both notifications stand there', (await shown()).every(n => n.stands), JSON.stringify(await shown())); const tones = await tab('tones'); check('both sounds were made', [660, 880, 784, 1047].every(t => tones.includes(t)), String(tones)); check('the number stands in the title', await tab("document.title==='(2) Talk It Done'"), await tab('document.title'));

  await tab.send('Page.bringToFront'); await click("document.querySelector('#bar button')"); const card = await until('the card', () => tab("(()=>{const t=document.querySelectorAll('.over')[1].innerText;return/Since|Nothing new/.test(t)&&t})()"), 15_000); console.log(`      ${card.replace(/\n+/g, ' | ')}`); await picture('2-what-did-i-miss');
  check('"What did I miss?" names the one that waits, then the one that is done', card.toLowerCase().indexOf(say(other)) > card.indexOf('Needs you') && card.toLowerCase().indexOf(say(menu)) > card.indexOf('Done') && card.indexOf('Done') > card.indexOf('Needs you') && /marmalade/i.test(card), card);
  asks.key('Escape'); await until('the notification to go', async () => !(await shown()).find(n => /needs you/.test(n.title)).open, 20_000); check('answered in its terminal: the notification is gone', true); await sleep(1500); check('and nothing called twice', (await shown()).length === 2, JSON.stringify(await shown()));
  const kept = readFileSync(join(state, 'state.json'), 'utf8'); check('no word of it in the log or on disk', !/marmalade|secret word|made\.txt/i.test(log + kept), log + kept); console.log(`      pictures: ${at('pictures')}`);
}); } finally { asks?.stop(); await chrome?.close().catch(() => {}); for (const p of kids) p.kill('SIGTERM'); }
if (process.exitCode) console.log(log.split('\n').slice(-10).join('\n'));
