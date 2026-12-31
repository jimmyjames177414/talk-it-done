// Typing to a session on the page in the browser, for real: the two programs, a Chrome and one throwaway session (Haiku). About a minute.
// node test/live/typing.mjs    It prints where its pictures lie
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { hash } from '../../service/src/browser.mjs';
import { startChrome } from '../chrome.mjs';
import { ROOT, check, hookSettings, run, sleep, until } from './harness.mjs';

// A home of its own, in which only the throwaway session is there
mkdirSync(ROOT, { recursive: true, mode: 0o700 });
const home = mkdtempSync(join(ROOT, 'typing-')), at = (...p) => join(home, ...p), state = at('.local/state/talk-it-done'), KEY = 'k'.repeat(43), CODE = 'c'.repeat(43), kids = [];
const put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true, mode: 0o700 }); writeFileSync(at(p), JSON.stringify(d), { mode: 0o600 }); };
const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const mode = m => put('.config/talk-it-done/screen.json', { browser: { port, key: KEY, typing: true, mode: m } }), up = () => new Promise(r => request({ port, host: '127.0.0.1' }, a => { a.resume(); r(a.statusCode === 200); }).on('error', () => r(false)).end());
put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64) }); mode('conversation'); mkdirSync(at('pictures'));
let chrome, log = '';
const program = n => { const p = spawn(process.execPath, [resolve(import.meta.dirname, `../../service/src/${n}.mjs`)], { env: { HOME: home, PATH: process.env.PATH } }); kids.push(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); };

await run('typing', { state }, async s => {
  const real = join(homedir(), '.claude'); mkdirSync(at('.claude/sessions'), { recursive: true }); symlinkSync(join(real, 'projects'), at('.claude/projects')); put('.claude/settings.json', { hooks: hookSettings() });
  for (const f of readdirSync(join(real, 'sessions'))) if (f.startsWith(`${s.reg().pid}.`)) symlinkSync(join(real, 'sessions', f), at('.claude/sessions', f));
  program('screen'); await until('the page', up); await until('its folder', () => existsSync(join(state, 'screen'))); program('main'); await until('its report', () => existsSync(join(state, 'status.json'))); await sleep(2500);

  // The page in Chrome, and a hand that types and clicks
  writeFileSync(join(state, 'screen/code.json'), JSON.stringify({ hash: hash(CODE).toString('hex'), until: Date.now() + 60_000 }));
  chrome = await startChrome(`http://127.0.0.1:${port}/#code=${CODE}`, at('chrome'), ['--window-size=1200,900']); const tab = chrome.first, IN = "document.querySelector('iframe').contentWindow", FIELD = "document.querySelector('#type textarea')";
  await until('the page with the session', () => tab(`!!${IN}.fed&&!!${IN}.oneOpen&&${IN}.oneOpen('${s.id}')==='${s.id}'`).catch(() => false), 30_000); await sleep(1500);
  const status = () => tab("document.querySelector('#type .st').innerText"), answer = () => tab(`${IN}.document.getElementById('flow').innerText`), said = async () => (await answer()).split('It said').at(-1);
  const type = async text => { await tab(`${FIELD}.focus()`); await tab.send('Input.insertText', { text }); await sleep(200); for (const type of ['keyDown', 'keyUp']) await tab.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: type === 'keyDown' ? '\r' : undefined }); };
  const click = async what => { const [x, y] = await tab(`(()=>{const r=document.querySelector('${what}').getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const picture = async name => writeFileSync(at('pictures', `${name}.png`), Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const says = (re, ms = 60_000) => until(`the page to say ${re}`, async () => re.test(await status()), ms).then(status);
  // What stands on the page in the very moment in which it says "Answered"
  const ask = async text => { await type(text); await says(/works on it/); return until('the end of the turn', () => tab(`(()=>{const t=document.querySelector('#type .st').innerText;return/^Answered|^It wants to/.test(t)&&{status:t,said:${IN}.document.getElementById('flow').innerText.split('It said').at(-1)}})()`), 60_000); };

  let r = await ask('What is the secret word in notes.txt? Name the file in your answer.');
  check('conversation: answered, and the answer stands there with the word', /marmalade/i.test(r.said), r.said); check('conversation: with the name of the file', /notes\.txt/.test(r.said), r.said); await picture('1-answer');
  r = await ask('Create a file called made.txt with the word hello in it.'); check('conversation: it changes nothing', !s.has('made.txt') && !s.asking()); check('conversation: it says so, and not the answer before', !!r.said.trim() && !/marmalade/i.test(r.said), r.said); await picture('2-refused');
  mode('act'); await sleep(4000); r = await ask('Now create the file made.txt with the word hello in it.'); check('act: it makes the file', s.has('made.txt'), s.screen().slice(-700)); check('act: the answer names it', /made\.txt/.test(r.said), r.said);
  r = await ask('Delete made.txt with rm.'); check('act: deleting waits for a yes', s.has('made.txt') && /^It wants to: delete\.\n/.test(r.status), r.status); check('act: the question names the file', /made\.txt/.test(r.status), r.status); console.log(`      ${r.status.replace(/\n/g, ' | ')}`); await picture('3-question');
  await type('yes'); await sleep(2500); check('act: a typed yes does not count', s.has('made.txt') && /does not count/.test(await status()), await status()); await tab(`${FIELD}.value=''`);
  await tab("document.querySelector('#type .st').scrollTop=1e6"); await until('Yes to be ready', () => tab("!document.querySelector('#type .yes').disabled"), 8000); await click('#type .yes'); await until('the file to go', () => !s.has('made.txt'), 45_000); check('act: a click on Yes deletes it', true); await says(/^Answered/); check('act: the last answer names it too', /made\.txt/.test(await said()), await said()); await picture('4-done');
  await s.settled(); await s.type('Use the Bash tool to run exactly: echo x > mine.txt'); await until('the typed edit', () => s.has('mine.txt') || s.asking(), 45_000); check('typed in its terminal, the session is its own again', s.has('mine.txt') && !s.asking());
  check('no word of it in the log', !/marmalade|secret word|made\.txt/i.test(log), log); console.log(`      pictures: ${at('pictures')}`);
});
await chrome?.close().catch(() => {}); for (const p of kids) p.kill('SIGTERM');
if (process.exitCode) console.log(log.split('\n').slice(-10).join('\n'));
