// Talking on the page in the browser, for real: the two programs, the two speech programs of scripts/speech, a Chrome and one throwaway session (Haiku). About a minute and a half.
// A voice of this PC makes the sentences, and Chrome takes them for its microphone. What Chrome plays is written down again, to see that the answer was heard.
// node test/live/talking.mjs    It prints where its pictures lie. Other ports for the speech programs: TALK_IT_DONE_HEARS_PORT, TALK_IT_DONE_SPEAKS_PORT
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { hash } from '../../service/src/browser.mjs';
import { createTalking } from '../../service/src/talking.mjs';
import { startChrome } from '../chrome.mjs';
import { ROOT, check, hookSettings, run, sleep, until } from './harness.mjs';

const speech = createTalking(), have = await speech.ready(); if (!have.hears || !have.speaks) { console.error('The speech programs do not answer: scripts/speech'); process.exit(1); }
mkdirSync(ROOT, { recursive: true, mode: 0o700 });
const home = mkdtempSync(join(ROOT, 'talking-')), at = (...p) => join(home, ...p), state = at('.local/state/talk-it-done'), KEY = 'k'.repeat(43), CODE = 'c'.repeat(43), kids = [], MIC = at('mic.wav');
const put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true, mode: 0o700 }); writeFileSync(at(p), JSON.stringify(d), { mode: 0o600 }); };
const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const mode = m => put('.config/talk-it-done/screen.json', { browser: { port, key: KEY, typing: true, mode: m } }), up = () => new Promise(r => request({ port, host: '127.0.0.1' }, a => { a.resume(); r(a.statusCode === 200); }).on('error', () => r(false)).end());
put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64) }); mode('conversation'); mkdirSync(at('pictures'));
let chrome, log = '';
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^TALK_IT_DONE_(HEARS|SPEAKS)_PORT$/.test(k)));
const program = n => { const p = spawn(process.execPath, [resolve(import.meta.dirname, `../../service/src/${n}.mjs`)], { env: { HOME: home, PATH: process.env.PATH, ...env } }); kids.push(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); };
// The sentence as the microphone will bring it, and how long that takes
async function record(text) { const { sound } = await speech.speak(text); if (!sound) throw new Error('the voice made no sound'); writeFileSync(MIC, sound); return (sound.length - 44) / sound.readUInt32LE(28) * 1000; }

await run('talking', { state }, async s => {
  const real = join(homedir(), '.claude'); mkdirSync(at('.claude/sessions'), { recursive: true }); symlinkSync(join(real, 'projects'), at('.claude/projects')); put('.claude/settings.json', { hooks: hookSettings() });
  for (const f of readdirSync(join(real, 'sessions'))) if (f.startsWith(`${s.reg().pid}.`)) symlinkSync(join(real, 'sessions', f), at('.claude/sessions', f));
  program('screen'); await until('the page', up); await until('its folder', () => existsSync(join(state, 'screen'))); program('main'); await until('its report', () => existsSync(join(state, 'status.json'))); await sleep(2500);

  await record('Hello.'); chrome = await startChrome('http://127.0.0.1:9/', at('chrome'), ['--window-size=1200,900', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${MIC}%noloop`]); const tab = chrome.first, IN = "document.querySelector('iframe').contentWindow";
  // All that the page plays is kept in it, piece by piece
  await tab.send('Page.enable'); await tab.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: "window.played=[];{const s=AudioBufferSourceNode.prototype.start;AudioBufferSourceNode.prototype.start=function(...a){played.push(this.buffer);return s.apply(this,a)}}" });
  writeFileSync(join(state, 'screen/code.json'), JSON.stringify({ hash: hash(CODE).toString('hex'), until: Date.now() + 60_000 })); await tab.send('Page.navigate', { url: `http://127.0.0.1:${port}/#code=${CODE}` }); await until('the page with the button', () => tab(`!!${IN}.fed&&!document.getElementById('talk').hidden`).catch(() => false), 30_000); await sleep(1500);
  const status = () => tab("document.querySelector('#talk .st').innerText"), below = () => tab("document.querySelector('#type .st').innerText"), says = (re, ms = 60_000) => until(`the button to say ${re}`, async () => re.test(await status()), ms);
  const mouse = async (type, what) => { const [x, y] = await tab(`(()=>{const r=document.querySelector('${what}').getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const picture = async name => writeFileSync(at('pictures', `${name}.png`), Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const say = async text => { const ms = await record(text), from = Date.now(); await mouse('mousePressed', '#talk .hold'); await says(/^I listen/); await sleep(ms + 400); await mouse('mouseReleased', '#talk .hold'); await says(/^(?!I listen|Writing)/); return from; };
  // What came out of the loudspeaker, written down by speech to text: the only proof that it was the answer
  const heard = async (n, ms = 60_000) => {
    await until('the answer to be read out', () => tab(`played.length>${n}`), ms); await until('its end', async () => !/Escape or a click stops it/.test(await status()), 60_000);
    let all = ''; for (let i = n; i < await tab('played.length'); i++) {
      const b = Buffer.from(await tab(`(async()=>{const b=played[${i}],o=new OfflineAudioContext(1,Math.ceil(b.duration*16000),16000),s=o.createBufferSource();s.buffer=b;s.connect(o.destination);AudioBufferSourceNode.prototype.start.call(s);played.pop();const f=(await o.startRendering()).getChannelData(0),p=new Uint8Array(Int16Array.from(f,v=>Math.max(-1,Math.min(1,v))*32767).buffer);let t='';for(let i=0;i<p.length;i+=8192)t+=String.fromCharCode(...p.subarray(i,i+8192));return btoa(t)})()`), 'base64');
      all += ` ${(await speech.hear(b.subarray(0, 60 * 32_000))).text}`;
    } return all.trim();
  };
  const count = () => tab('played.length');

  let n = await count(), from = await say('What sessions are running?'), r = await heard(n); check('from home: the list of sessions is heard', /(one|1) session/i.test(r), r); console.log(`      heard: ${r}`); await picture('1-home');
  n = await count(); from = await say('What is the secret word in the notes file?'); r = await heard(n); check('from home: the only session reads the file, and its answer is heard', /marmalade/i.test(r), r); console.log(`      ${((Date.now() - from) / 1000).toFixed(1)} s from the press to the end of the answer. heard: ${r}`);
  n = await count(); await say('Read your last response.'); r = await heard(n); check('from home: the last answer is heard again, without the session being asked', /marmalade/i.test(r), r);
  await until('the session in full', () => tab(`${IN}.openPage('sessions')&&${IN}.oneOpen('${s.id}')==='${s.id}'`)); await sleep(800); n = await count(); await say('Please create a file called made dot txt with the word hello in it.'); r = await heard(n); check('conversation: it changes nothing', !s.has('made.txt') && !s.asking(), r); check('conversation: and says so aloud', !/marmalade/i.test(r) && r.length > 10, r); console.log(`      heard: ${r}`); await picture('2-session');
  mode('act'); await sleep(4000); n = await count(); await say('Delete the file called notes.'); r = await heard(n); check('act: deleting waits for a yes', s.has('notes.txt') && /^It wants to: delete\./.test(await below()), `${await below()} ${r}`); check('act: the question is heard whole, with how to answer', /delete/i.test(r) && /click yes or no/i.test(r), r); console.log(`      heard: ${r}`); await picture('3-question');
  n = await count(); await say('Yes, you can delete it.'); r = await heard(n); const kept = await tab("document.querySelector('#type textarea').value"); check('act: a spoken yes in other words stays in the field, and that is heard', s.has('notes.txt') && /question a?waits/i.test(r) && /delete/i.test(kept) && /^It wants to: delete\./.test(await below()), `${r} / ${kept}`); await tab("document.querySelector('#type textarea').value=''");
  await tab("document.querySelector('#type .st').scrollTop=1e6"); await until('Yes to be ready', () => tab("!document.querySelector('#type .yes').disabled"), 8000); n = await count(); for (const t of ['mousePressed', 'mouseReleased']) await mouse(t, '#type .yes'); await until('the file to go', () => !s.has('notes.txt'), 45_000); check('act: a click on Yes deletes it', true); r = await heard(n); console.log(`      heard: ${r}`); await picture('4-done');
  check('no word of it in the log', !/marmalade|secret|notes|made/i.test(log), log); check('no sound in a file', !readdirSync(state, { recursive: true }).some(f => /\.(wav|webm|pcm)$/.test(f))); console.log(`      pictures: ${at('pictures')}`);
});
await chrome?.close().catch(() => {}); for (const p of kids) p.kill('SIGTERM');
if (process.exitCode) console.log(log.split('\n').slice(-10).join('\n'));
