// scripts/speech --voice from a copy of this repo in a scratch home, with stand-ins for systemctl, uv and python, and a small
// Wyoming server that behaves as the service file asks. Then the real voice.py with a pretend voice behind it.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { ASSISTANTS } from '../service/src/assistants.mjs';
import { DEFAULT, VOICES, createCast, describe, find, follows, marked, speak as said, voiceNow, wyoming } from '../service/speech/voices.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-speech-')), REPO = join(ROOT, 'the repo'), SRC = resolve(import.meta.dirname, '..');
after(() => rmSync(ROOT, { recursive: true, force: true }));
cpSync(SRC, REPO, { recursive: true, filter: p => !['.git', 'node_modules', 'docs', 'reference', 'test', 'custom_components'].includes(basename(p)) });
const put = (path, text, mode = 0o644) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); chmodSync(path, mode); return path; };
const event = (type, data = {}, sound = Buffer.alloc(0)) => Buffer.concat([Buffer.from(`${JSON.stringify({ type, data, payload_length: sound.length })}\n`), sound]);
const speak = async (...a) => Math.round(await said(...a) * 100) / 100;
const SOUND = { rate: 24000, width: 2, channels: 1 };

// how(): { voices, sound in seconds }, asked at every connection, or null for a program that is not there
async function server(how) {
  const texts = [], s = createServer(c => {
    const h = how(); if (!h) return c.destroy();
    let buf = ''; c.on('error', () => {}); c.on('data', d => {
      buf += d;
      for (let nl; (nl = buf.indexOf('\n')) >= 0; buf = buf.slice(nl + 1)) {
        const e = JSON.parse(buf.slice(0, nl));
        if (e.type === 'describe') c.write(event('info', { tts: [{ name: 'piper', installed: true, voices: h.voices }] }));
        if (e.type === 'synthesize') { texts.push(e.data.text); c.write(event('audio-start', SOUND)); if (h.sound) c.write(event('audio-chunk', SOUND, Buffer.alloc(h.sound * 48000))); c.write(event('audio-stop')); }
      }
    });
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); after(() => s.close());
  return { port: s.address().port, texts };
}

const OLD = '# the old one\nExecStart="python" "--voice" "en_US-ljspeech-high"\n';
async function box(how = () => ({ sound: 1 })) {
  const home = mkdtempSync(join(ROOT, 'home ')), at = p => join(home, p), read = p => readFileSync(at(p), 'utf8'), unit = '.config/systemd/user/talk-it-done-speaks.service', speech = '.local/share/talk-it-done/speech';
  put(at(unit), OLD); put(at('bin/systemctl'), '#!/bin/bash\necho "$*" >> "$HOME/systemctl.log"\n', 0o755);
  const python = '#!/bin/bash\necho "$0 $*" >> "$HOME/python.log"\n[ -e "$HOME/no-python" ] && { echo "no space left" >&2; exit 1; }\nexit 0\n';
  put(at('bin/uv'), `#!/bin/bash\necho "$*" >> "$HOME/uv.log"\nif [ "$1" = venv ]; then mkdir -p "\${!#}/bin"; cp "$HOME/${speech}/venv/bin/python" "\${!#}/bin/python"; fi\n`, 0o755);
  put(at(`${speech}/venv/bin/python`), python, 0o755);
  for (const v of ['en_US-ljspeech-high', 'en_US-kristin-medium']) for (const x of ['.onnx', '.onnx.json']) put(at(`${speech}/voices/${v}${x}`), 'x');
  for (const f of ['kokoro-v1.0.onnx', 'voices-v1.0.bin']) put(at(`${speech}/kokoro/${f}`), 'x');
  const s = await server(() => how(read(unit)));
  const run = (...args) => new Promise(r => execFile(process.execPath, [join(REPO, 'scripts/speech.mjs'), ...args], { env: { HOME: home, PATH: `${at('bin')}:/usr/bin:/bin`, TALK_IT_DONE_SPEAKS_PORT: String(s.port) } }, (err, out, bad) => r({ code: err?.code || 0, text: out + bad })));
  return { at, read, unit: () => read(unit), run, texts: s.texts, log: n => existsSync(at(n)) ? read(n) : '' };
}
const ready = (name, version = 'ready', sound = 1) => ({ sound, voices: [{ name, version, installed: true, languages: ['en_US'] }] });

test('every voice has what its program needs, and a sample\'s file name finds it', () => {
  assert.ok(VOICES[DEFAULT]); assert.equal(find('qwen0.6B-nora.wav'), 'qwen0.6b-nora'); assert.throws(() => find('nobody'), /--voices/);
  for (const v of Object.values(VOICES)) {
    if (v.engine !== 'piper') assert.ok(existsSync(join(SRC, `service/speech/${v.engine}-requirements.txt`)));
    if (v.engine === 'qwen') assert.ok(existsSync(join(SRC, `service/speech/${v.voice}.flac`)));
  }
});
test('--voices marks the one in use, and --dry changes nothing', async () => {
  const b = await box(); assert.match((await b.run('--voices')).text, /^\* piper-ljspeech-high/);
  const r = await b.run('--voice', 'piper-kristin-medium', '--dry'); assert.equal(r.code, 0, r.text); assert.match(r.text, /"en_US-kristin-medium"/);
  assert.equal(b.unit(), OLD); assert.equal(b.log('systemctl.log'), ''); assert.ok(!existsSync(b.at('.config/talk-it-done/voice.json')));
});
test('--voice restarts only the one service, tries it, and remembers it', async () => {
  const b = await box(unit => ready('kokoro-af_heart', /kokoro/.test(unit) ? 'ready' : null)), r = await b.run('--voice', 'kokoro-af_heart'); assert.equal(r.code, 0, r.text);
  assert.match(b.unit(), /voice\.py" "--engine" "kokoro" "--voice" "af_heart"/); assert.match(b.unit(), /HF_HUB_OFFLINE=1/); assert.equal(b.log('systemctl.log'), '--user daemon-reload\n--user restart talk-it-done-speaks.service\n');
  assert.equal(b.texts.length, 1); assert.doesNotMatch(b.texts[0], /computer/i); assert.match(b.log('uv.log'), /kokoro-requirements\.txt/);
  assert.match((await b.run('--voices')).text, /^\* kokoro-af_heart/m); assert.match((await b.run('--dry')).text, /af_heart/);
});
for (const [what, state, sound] of [['does not load', 'failed', 1], ['makes no sound', 'ready', 0]]) test(`a voice that ${what} gives way to the old one`, async () => {
  const b = await box(unit => /kokoro/.test(unit) ? ready('kokoro-af_heart', state, sound) : ready('en_US-ljspeech-high')), r = await b.run('--voice', 'kokoro-af_heart');
  assert.equal(r.code, 1); assert.match(r.text, /the old voice is back/); assert.equal(b.unit(), OLD); assert.equal(b.log('systemctl.log').match(/restart/g).length, 2); assert.ok(!existsSync(b.at('.config/talk-it-done/voice.json')));
});
test('a busy card is no reason to go back, and what cannot be installed changes nothing', async () => {
  const b = await box(() => ready('qwen0.6b-nora', 'card busy')), r = await b.run('--voice', 'qwen0.6b-nora'); assert.equal(r.code, 0, r.text); assert.match(r.text, /once the graphics card is free. Until then it is Piper/); assert.match(b.unit(), /"--need"/);
  const c = await box(); put(c.at('no-python'), ''); const n = await c.run('--voice', 'qwen0.6b-nora'); assert.equal(n.code, 1); assert.match(n.text, /no space left/); assert.equal(c.unit(), OLD); assert.equal(c.log('systemctl.log'), '');
});
test('--port keeps off the ports in use', async () => { const b = await box(); for (const p of ['10300', '80', 'x']) assert.match((await b.run('--voice', DEFAULT, '--port', p)).text, /needs a free port/); });

// ---- voice.py itself, with the Piper that is on this PC and a pretend better voice ----
const PY = process.env.TALK_IT_DONE_SPEECH_PYTHON || join(homedir(), '.local/share/talk-it-done/speech/venv/bin/python'), PIPER = resolve(PY, '../../../voices/en_US-ljspeech-high.onnx');
// A better voice says every text as half a second of loud sound, so it can be told from Piper. Some words make it misbehave
const PRETEND = `import json,os,sys,struct,time
def send(k,d=b''): sys.stdout.buffer.write(k+struct.pack('<I',len(d))+d); sys.stdout.buffer.flush()
if '%HOW%'=='broken': send(b'X',b'no model'); sys.exit(1)
if '%HOW%'=='late': time.sleep(2)
send(b'R',b'{"pace":%s}'%({'slow':b'1.6','crawls':b'5'}.get('%HOW%',b'0.1')))
for line in sys.stdin:
    m=json.loads(line)
    if 'stop' in m: continue
    half=struct.pack('<h',32000)*6000
    send(b'A',half)
    if 'crash' in m['text']: sys.exit(1)
    if 'trouble' in m['text']: send(b'X',b'Trouble'); continue
    if 'once' in m['text'] and not os.path.exists(__file__+'.once'): open(__file__+'.once','w'); sys.exit(1)
    if 'slowly' in m['text']: time.sleep(1)
    send(b'A',half); send(b'E')
    if 'last words' in m['text']: sys.exit(1)
`;
// How long the pretend voice was heard, and how long it was silent before its first word. Piper is never that loud, nor that even
const heard = (port, text) => { let loud = 0, before = 0, all = 0; return wyoming(port, [['synthesize', { text }]], (type, d, sound) => { for (let i = 0; i < sound.length; i += 2) { all++; const n = sound.readInt16LE(i); if (n === 32000) loud++; else if (!loud && !n) before++; } return type === 'audio-stop' ? { loud: loud / 24000, before: before / 24000, all: all / 24000 } : undefined; }); };
async function voice(how = 'fine', ...more) { return started(put(join(ROOT, `${how}.py`), PRETEND.replaceAll('%HOW%', how)), ['kokoro', 'x'], more); }
async function started(program, [engine, who], more) {
  const free = createServer(); await new Promise(r => free.listen(0, '127.0.0.1', r)); const { port } = free.address(); await new Promise(r => free.close(r));
  const p = spawn(PY, [join(SRC, 'service/speech/voice.py'), '--engine', engine, '--voice', who, '--name', 'pretend', '--port', String(port), '--piper', PIPER, '--pretend', program, ...more]); after(() => p.kill());
  let log = ''; p.stderr.on('data', d => log += d); p.stdout.on('data', d => log += d);
  const state = async () => (await describe(port).catch(() => []))[0]?.version, wait = async want => { for (let i = 0; i < 150; i++) { if (await state() === want) return; await new Promise(r => setTimeout(r, 100)); } assert.fail(`never ${want}: ${log}`); };
  return { port, log: () => log, wait, state };
}
const skip = !existsSync(PY) || !existsSync(PIPER);
// As Home Assistant asks: a stream, with the whole text again in the middle for old servers
const stream = (port, ...chunks) => { let s = 0, starts = 0; return wyoming(port, [['synthesize-start'], ...chunks.map(text => ['synthesize-chunk', { text }]), ['synthesize', { text: chunks.join('') }], ['synthesize-stop']], (type, d, sound) => { if (type === 'audio-start') starts++; if (type === 'audio-chunk') s += sound.length / 48000; return type === 'synthesize-stopped' ? { s: Math.round(s * 100) / 100, starts } : undefined; }); };
test('voice.py: speaks both ways, one start for one answer, and keeps the text to itself', { skip }, async () => {
  const v = await voice(); await v.wait('ready');
  assert.equal(await speak(v.port, 'Purple elephants.'), .5); assert.deepEqual(await stream(v.port, 'Purple ele', 'phants. They are ', 'here.'), { s: .5, starts: 1 }); assert.deepEqual(await stream(v.port, ''), { s: 0, starts: 1 });
  assert.doesNotMatch(v.log(), /elephant/i);
});
test('voice.py: a reply without a word is a short silence, not nothing: the Echo waits for a sound', { skip }, async () => { const v = await voice('broken'); await v.wait('failed'); const s = await speak(v.port, '\u2026'); assert.ok(s > .05 && s < .3, `${s} s`); });
test('voice.py: an answer is spoken by Piper when the better voice breaks, and the next one after a listener left is whole', { skip }, async () => {
  const v = await voice(); await v.wait('ready');
  assert.ok(await speak(v.port, 'There is trouble with the purple elephants.') > 1.5); assert.equal(await speak(v.port, 'Fine again.'), .5);
  await wyoming(v.port, [['synthesize', { text: 'Say this slowly.' }]], type => type === 'audio-chunk' ? true : undefined); assert.equal(await speak(v.port, 'After that.'), .5);
  assert.ok(await speak(v.port, 'Now it will crash on the purple elephants.') > 1.5); assert.equal((await heard(v.port, 'And the next one waits for it.')).loud, .5);
  assert.doesNotMatch(v.log(), /elephant|slowly/i);
});
test('voice.py: without the better voice Piper speaks from the start', { skip }, async () => { const v = await voice('broken'); await v.wait('failed'); assert.ok(await speak(v.port, 'It is still spoken.') > .8); assert.match(v.log(), /no model/); });
test('voice.py: with --rest 0 the better voice comes back by itself, without one, or at night, it waits for the next word', { skip }, async () => {
  const stays = await voice('fine', '--rest', '0', '--again', '3'), rests = await voice('fine', '--rest', '600', '--again', '3'), night = await voice('fine', '--rest', '0', '--again', '3', '--hours', '0-0'); await Promise.all([stays, rests, night].map(v => v.wait('ready')));
  for (const v of [stays, rests, night]) { await speak(v.port, 'These are its last words.'); await v.wait('failed'); }
  await stays.wait('ready'); await new Promise(r => setTimeout(r, 4000)); assert.notEqual(await rests.state(), 'ready'); assert.notEqual(await night.state(), 'ready');
});
test('voice.py: rather a pause than a second voice: an answer waits while the better one loads, breaks once, or is a little too slow', { skip }, async () => {
  const [once, slow, crawls] = await Promise.all(['once', 'slow', 'crawls'].map(h => voice(h))); await Promise.all([once.wait('ready'), slow.wait('too slow'), crawls.wait('too slow')]);
  const late = await voice('late'); await late.wait('loading'); let h = await heard(late.port, 'Purple elephants.'); assert.equal(h.loud, .5); assert.ok(h.before > .4 && h.before < 4, `${h.before} s of silence`); assert.equal(h.all, h.loud + h.before, 'nobody else spoke');
  h = await heard(once.port, 'This breaks once.'); assert.equal(h.loud, .75, 'half of it, and then all of it'); assert.match(once.log(), /once more/); assert.doesNotMatch(once.log(), /Piper/);
  h = await heard(slow.port, 'Say this slowly.'); assert.equal(h.loud, .5); assert.ok(h.before >= .7, 'made whole before it is said'); assert.match(slow.log(), /takes 1\.6 times/);
  h = await heard(crawls.port, 'Purple elephants walk here.'); assert.equal(h.loud, 0); assert.ok(h.all > .8); assert.match(crawls.log(), /Piper speaks/);
  for (const v of [late, once, slow, crawls]) assert.doesNotMatch(v.log(), /elephant|slowly|breaks/i);
});

// ---- The voice follows the assistant on the Show ----
// Whose recording is whose stands in assistants.mjs. NOBODYS: a recorded voice of no assistant, or one of Piper when each has an owner
const voiceOf = id => ASSISTANTS.find(a => a.id === id).voice, LINES = `qwen0.6b-${voiceOf('line')}`, HERS = `qwen0.6b-${voiceOf('rachel')}`, NOBODYS = Object.keys(VOICES).find(n => VOICES[n].engine === 'qwen' && !ASSISTANTS.some(a => a.voice === VOICES[n].voice)) || 'piper-kristin-medium';
test('which voice: only when the one chosen for this PC is an assistant\'s, and only once the user has picked one on the Show', () => {
  const dir = mkdtempSync(join(ROOT, 'choice ')), is = put(join(dir, 'voice.json'), JSON.stringify({ voice: LINES })), choice = join(dir, 'assistant.json');
  assert.deepEqual([LINES, HERS, NOBODYS, 'kokoro-af_heart', DEFAULT, 'nobody'].map(n => !!follows(n)), [true, true, false, false, false, false]);
  assert.equal(voiceNow(is, choice), '', 'nobody picked'); put(choice, '{"id":"rachel"}'); assert.equal(voiceNow(is, choice), voiceOf('rachel')); put(choice, '{"id":"line"}'); assert.equal(voiceNow(is, choice), voiceOf('line'));
  for (const v of [JSON.stringify({ voice: NOBODYS }), '{"voice":"piper-ljspeech-high"}', 'broken', 'null']) { put(is, v); assert.equal(voiceNow(is, choice), '', v); } assert.equal(voiceNow(join(dir, 'none'), choice), '');
  const a = marked('On it.', 'line'), b = marked('On it.', 'rachel'); assert.notEqual(a, b); assert.ok(a.endsWith('On it.')); assert.equal(marked(a, 'rachel'), b, 'one mark, never two'); assert.equal([...a].length, 10);
});
test('an answer carries the mark of the assistant\'s voice, whole and piece by piece, and none when another voice was chosen for this PC', () => {
  const dir = mkdtempSync(join(ROOT, 'cast ')), file = put(join(dir, 'voice.json'), JSON.stringify({ voice: LINES })), choice = put(join(dir, 'assistant.json'), '{"id":"rachel"}'), c = createCast({ file, choice }), m = x => marked(x, voiceOf('rachel'));
  assert.deepEqual(c.mark({ speech: 'Okay.', pieces: ['One.', 'Two.'], reading: 'r1' }), { speech: m('Okay.'), pieces: [m('One.'), m('Two.')], reading: 'r1' }); assert.deepEqual(c.mark({ kind: 'hush' }), { kind: 'hush' });
  put(file, JSON.stringify({ voice: NOBODYS })); assert.deepEqual(c.mark({ speech: 'Okay.' }), { speech: 'Okay.' });
});
test('the service of an assistant\'s voice is told whom to follow; another voice, or one tried beside it, is not', async () => {
  const b = await box(), dry = async v => (await b.run('--voice', v, '--dry')).text;
  const text = await dry(LINES); assert.ok(text.includes(`"--follow" "${ASSISTANTS.map(a => `${a.id}=${a.voice}`).join()}" "--choice" "`), text); assert.match(text, /"[^"]+talk-it-done\/assistant\.json"/); assert.doesNotMatch(await dry(NOBODYS), /--follow/);
  const c = await box(() => ready(LINES)), r = await c.run('--voice', LINES); assert.equal(r.code, 0, r.text); assert.match(r.text, /follows the assistant/); assert.match(c.unit(), /--follow/);
});
// Says each text as one tenth of a second for every letter of the voice's name, so a name can be told by its length
const NAMED = `import json,sys,struct
def send(k,d=b''): sys.stdout.buffer.write(k+struct.pack('<I',len(d))+d); sys.stdout.buffer.flush()
send(b'R',b'{"pace":0.1}')
for line in sys.stdin:
    m=json.loads(line)
    if 'stop' in m: continue
    if any(ord(c)>0xE0000 for c in m['text']): sys.exit(1)
    send(b'A',struct.pack('<h',32000)*2400*len(m.get('voice','')or'nobody chosen')); send(b'E')
`;
test('voice.py: speaks as the assistant that is chosen, read again for each answer, and as the text says when it says so', { skip }, async () => {
  const choice = put(join(mkdtempSync(join(ROOT, 'who ')), 'assistant.json'), '{"id":"rachel"}'), follow = ['--follow', 'rachel=rachel,line=line', '--choice', choice], v = await started(put(join(ROOT, 'named.py'), NAMED), ['qwen', 'line'], follow); await v.wait('ready');
  const [RACHEL, LINE, NOBODY] = [.6, .4, 1.3];
  assert.equal(await speak(v.port, 'Hello there.'), RACHEL); put(choice, '{"id":"line"}'); assert.equal(await speak(v.port, 'Hello there.'), LINE);
  for (const bad of ['{"id":"nobody"}', 'broken', '[]', '{"id":["line"]}']) { put(choice, bad); assert.equal(await speak(v.port, 'Hello there.'), LINE, bad); } rmSync(choice); assert.equal(await speak(v.port, 'Hello there.'), LINE);
  assert.equal(await speak(v.port, marked('Hello there.', 'rachel')), RACHEL); assert.deepEqual(await stream(v.port, marked('Hello there.', 'rachel')), { s: RACHEL, starts: 1 }); assert.equal(await speak(v.port, marked('Hello there.', '../../etc')), LINE);
  assert.equal(await speak(v.port, `${marked('One piece.', 'rachel')} ${marked('Another piece.', 'rachel')}`), RACHEL); assert.doesNotMatch(v.log(), /broke/);
  put(choice, '{"id":"rachel"}'); const hand = await started(join(ROOT, 'named.py'), ['qwen', 'nora'], follow), other = await started(join(ROOT, 'named.py'), ['kokoro', 'line'], follow); await Promise.all([hand, other].map(x => x.wait('ready')));
  for (const x of [hand, other]) assert.equal(await speak(x.port, marked('Hello there.', 'rachel')), NOBODY, 'chosen by hand: nothing changes');
});
test('voice.py: a recording that is missing or broken gives way to the voice it was started with, without loading the model again', { skip }, async () => {
  const dir = mkdtempSync(join(ROOT, 'fake ')), loads = join(dir, 'loads'); put(join(dir, 'torch.py'), 'def manual_seed(n): pass\n');
  // Stands in for the model: writes down what it was asked for
  put(join(dir, 'faster_qwen3_tts.py'), `import numpy, os
class FasterQwen3TTS:
    @classmethod
    def from_pretrained(c, name): open(${JSON.stringify(loads)}, 'a').write('load\\n'); return c()
    def generate_voice_clone_streaming(self, text, ref_audio, ref_text, **k):
        who = os.path.basename(ref_audio)
        open(${JSON.stringify(loads)}, 'a').write(who + '\\n')
        if who == 'bad.flac': raise ValueError('not sound')
        if who == 'half.flac': yield numpy.zeros(10, 'float32'), 0, 0; raise ValueError('half way')
        yield numpy.zeros(10, 'float32'), 0, 0
`);
  cpSync(join(SRC, 'service/speech/voice.py'), join(dir, 'voice.py')); for (const [f, t] of [['line', 'Words.'], ['rachel', 'Words.'], ['bad', 'Words.'], ['half', 'Words.'], ['empty', ' ']]) { put(join(dir, `${f}.flac`), 'x'); put(join(dir, `${f}.txt`), t); }
  const p = spawn(PY, [join(dir, 'voice.py'), '--worker', '--engine', 'qwen', '--voice', 'line', '--name', 'x', '--piper', 'x', '--model', '0.6B'], { env: { ...process.env, PYTHONPATH: dir } }); after(() => p.kill());
  let buf = Buffer.alloc(0), kinds = '', wake = () => {}; p.stdout.on('data', d => { buf = Buffer.concat([buf, d]); while (buf.length >= 5 && buf.length >= 5 + buf.readUInt32LE(1)) { kinds += String.fromCharCode(buf[0]); buf = buf.subarray(5 + buf.readUInt32LE(1)); } wake(); });
  const until = async re => { while (!re.test(kinds)) await new Promise(r => { wake = r; }); const k = kinds; kinds = ''; return k; }, asked = () => readFileSync(loads, 'utf8').trim().split('\n');
  assert.equal(await until(/[RX]$/), 'R'); let n = asked().length, id = 0;
  const say = async voice => { p.stdin.write(`${JSON.stringify({ id: ++id, text: 'Hello.', ...(voice && { voice }) })}\n`); const k = await until(/[EX]$/), did = asked().slice(n); n = asked().length; return [k, ...did]; };
  assert.deepEqual(await say(), ['AE', 'line.flac']); assert.deepEqual(await say('rachel'), ['AE', 'rachel.flac']); assert.deepEqual(await say('line'), ['AE', 'line.flac']);
  assert.deepEqual(await say('gone'), ['AE', 'line.flac']); assert.deepEqual(await say('empty'), ['AE', 'line.flac']); assert.deepEqual(await say('bad'), ['AE', 'bad.flac', 'line.flac']); assert.deepEqual(await say('half'), ['AX', 'half.flac'], 'not two voices in one sentence');
  assert.equal(asked().filter(x => x === 'load').length, 1);
});
