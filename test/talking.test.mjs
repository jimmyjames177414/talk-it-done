// Talking on the page in the browser, the part on the PC: the form of the sound, the two speech programs behind it, and scripts/speech on a PC without Home Assistant.
// Stand-ins for the programs (speakers.mjs), for systemctl, uv and python. The page itself is in talk.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { createServer } from 'node:net';
import { basename, dirname, join, resolve } from 'node:path';
import { ASSISTANTS, choose } from '../service/src/assistants.mjs';
import { MOST_SOUND, createTalking, samples, wavHead } from '../service/src/talking.mjs';
import { marked } from '../service/speech/voices.mjs';
import { RATE, speakers } from './speakers.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-talking-')), REPO = join(ROOT, 'the repo'), SRC = resolve(import.meta.dirname, '..'); after(() => rmSync(ROOT, { recursive: true, force: true }));
cpSync(SRC, REPO, { recursive: true, filter: p => !['.git', 'node_modules', 'docs', 'test'].includes(basename(p)) });
const wav = (seconds, form) => { const s = Buffer.alloc(Math.round(seconds * 16_000) * 2, 1); return Buffer.concat([wavHead(s.length, form), s]); }, none = join(ROOT, 'none.json');

test('only sound of the one form is taken: its head, its size and its length', () => {
  assert.equal(samples(wav(1)).length, 32_000); assert.equal(samples(wav(60.5)).length, 60.5 * 32_000);
  for (const form of [{ rate: 44_100, width: 2, channels: 1 }, { rate: 16_000, width: 1, channels: 1 }, { rate: 16_000, width: 2, channels: 2 }]) assert.equal(samples(wav(1, form)), null, JSON.stringify(form));
  assert.equal(samples(wav(.1)), null); assert.equal(samples(wav(62)), null); assert.equal(samples(Buffer.alloc(0)), null); assert.equal(samples(Buffer.alloc(9000)), null); assert.equal(samples(Buffer.concat([wav(1), Buffer.alloc(2)])), null, 'more than its head says'); assert.equal(samples(wav(1).subarray(0, -2)), null, 'less');
  for (let i = 0; i < 44; i++) { const b = wav(1); b[i] ^= 1; assert.equal(samples(b), null, `byte ${i} of the head`); } assert.ok(samples(wav(61)) && wav(61).length === MOST_SOUND);
});
test('the sound goes to the one program and comes back as words, a text to the other and comes back as sound', async () => {
  const p = await speakers({ words: () => ' What is\u0007 left? ' }), t = createTalking({ hears: p.port, speaks: p.port, voice: none }), sound = samples(wav(2.5));
  assert.deepEqual(await t.ready(), { hears: true, speaks: true }); assert.deepEqual(await t.hear(sound), { text: 'What is left?' }); assert.deepEqual(p.heard[0].form, { rate: 16_000, width: 2, channels: 1 }); assert.ok(p.heard[0].sound.equals(sound));
  const { sound: s } = await t.speak('Two things.'); assert.deepEqual(p.said, ['Two things.']); assert.ok(s.subarray(0, 44).equals(wavHead(s.length - 44, { rate: RATE, width: 2, channels: 1 }))); assert.equal(s.length - 44, Math.round(.4 * RATE) * 2); await p.close();
  assert.deepEqual(await t.ready(), { hears: false, speaks: false }); assert.deepEqual(await t.hear(sound), { gone: true }); assert.deepEqual(await t.speak('Hello'), { gone: true });
});
test('a program that breaks off, says nothing or is not wanted any more', async () => {
  const p = await speakers({ words: () => null, seconds: () => 0 }), t = createTalking({ hears: p.port, speaks: p.port, voice: none }); assert.deepEqual(await t.hear(samples(wav(1))), { failed: true }); assert.deepEqual(await t.speak('Hello'), { failed: true }); await p.close();
  const slow = await speakers({ late: 5000 }), u = createTalking({ hears: slow.port, speaks: slow.port, voice: none }), stop = new AbortController(), a = u.hear(samples(wav(1)), stop.signal), b = u.speak('Hello', stop.signal); setTimeout(() => stop.abort(), 200);
  const from = Date.now(); assert.deepEqual([await a, await b], [{ failed: true }, { failed: true }]); assert.ok(Date.now() - from < 3000); await new Promise(r => setTimeout(r, 100)); assert.equal(slow.cut(), 2, 'the programs are left at once'); assert.deepEqual(await u.speak('x', stop.signal), { failed: true }); await slow.close();
});
test('one at a time, and so many in a minute', async () => {
  let t0 = 1000; const p = await speakers({ late: 50 }), t = createTalking({ hears: p.port, speaks: p.port, voice: none, now: () => t0 }), s = samples(wav(.3)), first = t.hear(s); assert.deepEqual(await t.hear(s), { busy: true }); assert.ok((await first).text);
  for (let i = 1; i < 20; i++) assert.ok((await t.hear(s)).text, String(i)); assert.deepEqual(await t.hear(s), { busy: true }); t0 += 60_001; assert.ok((await t.hear(s)).text);
  const many = await Promise.all(Array.from({ length: 6 }, () => t.speak('x'))); assert.deepEqual(many.map(r => !!r.sound), [true, true, true, true, false, false]); assert.equal(p.said.length, 4); await p.close();
});
test('the voice follows the assistant here too, as for a Show', async () => {
  const file = join(ROOT, 'voice.json'), choice = join(ROOT, 'assistant.json'), p = await speakers(), t = createTalking({ hears: p.port, speaks: p.port, voice: file, choice });
  for (const a of ASSISTANTS) { choose(a.id, choice); writeFileSync(file, '{"voice":"qwen0.6b-line"}'); await t.speak('Hello'); assert.equal(p.said.at(-1), marked('Hello', a.voice)); writeFileSync(file, '{"voice":"piper-ljspeech-high"}'); await t.speak('Hello'); assert.equal(p.said.at(-1), 'Hello'); }
  await p.close();
});

// ---- scripts/speech ----
const put = (path, text, mode = 0o644) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); chmodSync(path, mode); };
async function box({ config = '{"secret":"x","mqtt":{}}', login = false, up = true } = {}) {
  const home = mkdtempSync(join(ROOT, 'home ')), at = p => join(home, p), speech = '.local/share/talk-it-done/speech', p = await speakers(); after(() => p.close());
  put(at('bin/systemctl'), `#!/bin/bash\necho "$*" >> "$HOME/systemctl.log"\n[[ "$*" == *is-active* ]] && exit ${up ? 0 : 3}\nexit 0\n`, 0o755);
  put(at('bin/uv'), '#!/bin/bash\necho "$*" >> "$HOME/uv.log"\nif [ "$1" = venv ]; then mkdir -p "${!#}/bin"; cp "$HOME/python" "${!#}/bin/python"; fi\n', 0o755); put(at('python'), '#!/bin/bash\n[[ "$*" == *ffmpeg* ]] && echo /usr/bin/ffmpeg\nexit 0\n', 0o755);
  if (config) put(at('.config/talk-it-done/config.json'), config); if (login) put(at('.config/talk-it-done/home-assistant.json'), '{"username":"home","password":"x"}');
  const run = (...args) => new Promise(r => execFile(process.execPath, [join(REPO, 'scripts/speech.mjs'), ...args], { env: { HOME: home, PATH: `${at('bin')}:/usr/bin:/bin`, TALK_IT_DONE_SPEAKS_PORT: String(p.port), TALK_IT_DONE_HEARS_PORT: String(p.port), TALK_IT_DONE_HA: 'http://127.0.0.1:9' } }, (err, out, bad) => r({ code: err?.code || 0, text: out + bad })));
  return { home, port: p.port, at, run, read: f => readFileSync(at(f), 'utf8'), has: f => existsSync(at(f)), unit: n => readFileSync(at(`.config/systemd/user/talk-it-done-${n}.service`), 'utf8'), speech };
}
test('scripts/speech without Home Assistant: both programs, on this PC only and on the processor, and what comes next', async () => {
  const b = await box(), r = await b.run(); assert.equal(r.code, 0, r.text); assert.match(b.read('systemctl.log'), /enable --quiet talk-it-done-hears\.service talk-it-done-speaks\.service\n--user restart talk-it-done-hears\.service talk-it-done-speaks\.service/);
  assert.match(b.unit('hears'), /hear\.py" "--uri" "tcp:\/\/127\.0\.0\.1:\d+".*nemo-parakeet.*"int8"/); assert.match(b.unit('speaks'), /"wyoming_piper" "--uri" "tcp:\/\/127\.0\.0\.1:\d+"/); for (const n of ['hears', 'speaks']) { assert.doesNotMatch(b.unit(n), /cuda|gpu|0\.0\.0\.0/i); assert.match(b.unit(n), /^Environment=TMPDIR=%t$/m, 'the sound never lies on the disk'); }
  assert.match(r.text, /Next: ~\/|Next: /); assert.match(r.text, /scripts\/screen, and open.*Hold to talk/); assert.doesNotMatch(r.text, /undefined|null/); assert.match(r.text, /For an Echo Show.*scripts\/home-assistant/);
  put(b.at('.config/talk-it-done/screen.json'), '{"browser":{"port":4600,"key":"SECRET"}}'); const again = await b.run(); assert.match(again.text, /Next: open http:\/\/127\.0\.0\.1:4600/); assert.doesNotMatch(again.text, /SECRET/);
  const off = await b.run('--remove'); assert.equal(off.code, 0, off.text); assert.doesNotMatch(off.text, /Home Assistant/); assert.ok(!b.has('.config/systemd/user/talk-it-done-hears.service') && !b.has('.config/systemd/user/talk-it-done-speaks.service'));
});
test('scripts/speech: before scripts/install, with a Home Assistant elsewhere, and with another program at its ports', async () => {
  assert.match((await (await box({ config: '' })).run()).text, /Next: .*scripts\/install, then .*scripts\/screen/);
  const r = await (await box({ config: '{"secret":"x","mqtt":{"url":"mqtt://192.0.2.4"}}' })).run(); assert.equal(r.code, 0, r.text); assert.match(r.text, /another computer does not use these two.*step 7/);
  const b = await box({ up: false }), no = await b.run(); assert.equal(no.code, 1); assert.match(no.text, /another program listens on port \d+/); assert.ok(!b.has('uv.log') && !b.has('.config/systemd'));
});
test('scripts/speech with Home Assistant on this PC goes on to tell it, as before', async () => { const r = await (await box({ login: true })).run(); assert.equal(r.code, 1); assert.doesNotMatch(r.text, /Next:/); assert.match(r.text, /started speech to text and text to speech/); });

test('scripts/doctor says whether you can talk on the page, and when an older set-up puts sound on the disk', async () => {
  const b = await box(); put(b.at('.config/talk-it-done/screen.json'), '{"browser":{"port":9,"key":"SECRET","typing":true}}'); const doctor = ports => new Promise(r => execFile(process.execPath, [join(REPO, 'scripts/doctor.mjs')], { env: { HOME: b.home, PATH: `${b.at('bin')}:/usr/bin:/bin`, TALK_IT_DONE_HEARS_PORT: String(ports), TALK_IT_DONE_SPEAKS_PORT: String(ports) } }, (err, out, bad) => r(out + bad)));
  assert.match(await doctor(9), /WAIT  you cannot talk on the page.*speech to text and the voice do not answer\n.*scripts\/speech/); await b.run(); const good = await doctor(b.port); assert.match(good, /PASS  you can talk on the page/); assert.doesNotMatch(good, /older version|SECRET/); assert.match(await doctor(9), /FAIL  you cannot talk on the page/);
  const f = b.at('.config/systemd/user/talk-it-done-hears.service'); writeFileSync(f, readFileSync(f, 'utf8').replace('TMPDIR=%t', 'X=1')); assert.match(await doctor(b.port), /WAIT  each request lies in a file on the disk.*older version/);
});

// The two real programs, on the processor and at ports of their own, where scripts/speech put them or TALK_IT_DONE_SPEECH_PYTHON says
const PYTHON = process.env.TALK_IT_DONE_SPEECH_PYTHON || join(homedir(), '.local/share/talk-it-done/speech/venv/bin/python'), VOICES = join(PYTHON, '../../../voices'), HUB = join(homedir(), '.cache/huggingface/hub'), voice = existsSync(VOICES) && readdirSync(VOICES).find(f => f.endsWith('.onnx'))?.slice(0, -5);
const missing = !(existsSync(PYTHON) && voice && existsSync(join(HUB, 'models--istupakov--parakeet-tdt-0.6b-v2-onnx'))) && 'the speech programs are not here';
test('the real speech programs: a sentence is spoken, heard again, and stands in no log and no file', { skip: missing, timeout: 110_000 }, async t => {
  const dir = mkdtempSync(join(ROOT, 'real-')), ports = await Promise.all([0, 0].map(() => new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); }))), env = { HOME: homedir(), PATH: process.env.PATH, TMPDIR: dir, HF_HUB_OFFLINE: '1', CUDA_VISIBLE_DEVICES: '', PYTHONDONTWRITEBYTECODE: '1', TALK_IT_DONE_HEARD: join(dir, 'heard') }; let log = '';
  for (const args of [[join(SRC, 'service/speech/hear.py'), '--uri', `tcp://127.0.0.1:${ports[0]}`, '--data-dir', dir, '--download-dir', HUB, '--stt-library', 'onnx-asr', '--model', 'nemo-parakeet-tdt-0.6b-v2', '--onnx-quantization', 'int8', '--language', 'en', '--local-files-only'], ['-m', 'wyoming_piper', '--uri', `tcp://127.0.0.1:${ports[1]}`, '--data-dir', VOICES, '--download-dir', dir, '--voice', voice]]) { const p = spawn(PYTHON, args, { env, cwd: dir }); t.after(() => p.kill('SIGKILL')); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); }
  const talk = createTalking({ hears: ports[0], speaks: ports[1], voice: none }); for (let i = 0; i < 400 && !Object.values(await talk.ready()).every(Boolean); i++) await new Promise(r => setTimeout(r, 200));
  const { sound } = await talk.speak('Tell the garden to list the open tasks.'); assert.ok(sound, log.slice(-600)); const from = sound.readUInt32LE(24), n = Math.floor((sound.length - 44) / 2 * 16_000 / from), s = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) s.writeInt16LE(sound.readInt16LE(44 + Math.floor(i * from / 16_000) * 2), i * 2);
  const wave = Buffer.concat([wavHead(s.length), s]), { text } = await talk.hear(samples(wave)); assert.match(text, /garden.*list.*open tasks/i); assert.match(log, /s of sound, \d+ words/); assert.doesNotMatch(log, /garden|tasks/i); await new Promise(r => setTimeout(r, 300)); assert.deepEqual(readdirSync(dir, { recursive: true }).filter(f => /\.wav$/.test(f)), []);
});
