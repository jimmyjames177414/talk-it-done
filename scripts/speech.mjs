// Speech to text and text to speech on this PC, to talk on the page in the browser (scripts/screen) or to an Echo without Alexa. Both run on the processor, listen on
// 127.0.0.1 only, and nothing that is said leaves the PC. When Home Assistant runs on this PC it is told about them, and gets the assistant "Talk It Done". Safe to run again.
//   scripts/speech             --remove stops both and takes them out of systemd and Home Assistant
//   scripts/speech --voices    lists the voices
//   scripts/speech --voice <name>    speaks with that one from now on; the old one comes back when it does not work
//        --dry    gets everything the voice needs and shows its service, but changes nothing
//        --port 10201    runs the voice there until Ctrl-C, beside the one in use
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { ASSISTANT as NAME, answers, assistant, signIn, signInOr, until } from './ha.mjs';
import { ASSISTANTS, CHOICE as ASSISTANT } from '../service/src/assistants.mjs';
import { clockHour, readSettings } from '../service/src/settings.mjs';
import { DEFAULT, VOICES as TABLE, describe, find, follows, speak } from '../service/speech/voices.mjs';
import { CONFIG, CONFIG_DIR, HA_LOGIN, HOME, REPO, SPEECH, SPEECH_UNITS, browserOf, checkTool, parse, portOpen, long, script, systemctl, which, tilde, unitFile, writeAtomic } from './lib.mjs';

const VENV = join(SPEECH, 'venv'), PYTHON = join(VENV, 'bin/python'), MODELS = join(SPEECH, 'models'), VOICES = join(SPEECH, 'voices'), FALLBACK = TABLE[DEFAULT].voice, CHOICE = join(CONFIG_DIR, 'voice.json');
const HEARS = Number(process.env.TALK_IT_DONE_HEARS_PORT || 10300), SPEAKS = Number(process.env.TALK_IT_DONE_SPEAKS_PORT || 10200), WHISPER = /whisper/i, PIPER = /piper/i;
// Parakeet v2 on the processor. On long requests, spoken quietly beside a fan, it had 24 words of 100 wrong, Whisper small.en 39. It takes no words in advance, and no graphics card:
// the voice gives that up when another program opens it
const HUB = join(HOME, '.cache/huggingface/hub'), EARS = 'nemo-parakeet-tdt-0.6b-v2', EARS_HERE = join(HUB, 'models--istupakov--parakeet-tdt-0.6b-v2-onnx');
const done = text => console.log(`Done: ${text}`);
function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(`${cmd} failed:\n${(r.stderr || r.stdout || r.error?.message || '').trim().split('\n').slice(-8).join('\n')}`);
  return r.stdout.trim();
}
const ctl = (...args) => { const r = systemctl(...args); if (!r.ok) throw new Error(`systemctl --user ${args.join(' ')} failed:\n${r.err}`); };

const unit = (what, args, python = PYTHON, env = []) => `# Written by ${script('speech')}: run that again instead of editing this
[Unit]
Description=Talk It Done: ${what}

[Service]
# Each request, and each answer, lies in a file for a moment. %t is in memory, so none is ever on the disk
Environment=TMPDIR=%t
ExecStart="${python}" ${args.map(a => `"${a.replace(/[\\"]/g, '\\$&').replace(/%/g, '%%')}"`).join(' ')}
${['HF_HUB_DISABLE_TELEMETRY=1', ...env].map(e => `Environment=${e}\n`).join('')}UMask=0077
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
`;

async function programs() {
  const from = join(REPO, 'ha/speech-requirements.txt'), want = readFileSync(from, 'utf8'), stamp = join(VENV, 'talk-it-done-requirements.txt');
  for (const d of [SPEECH, MODELS, VOICES]) mkdirSync(d, { recursive: true, mode: 0o700 });
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== want) {
    long('getting the speech programs, about 0.6 GB on the disk, one to five minutes');
    if (!existsSync(PYTHON)) run('uv', ['venv', '--quiet', '--python', '3.12', VENV]);
    run('uv', ['pip', 'install', '--quiet', '-p', PYTHON, '-r', from]); writeAtomic(stamp, want); done('installed the programs for speech to text and for Piper');
  }
  // Home Assistant turns sound from one format into another with this. A link, so its settings need not know the version
  const ffmpeg = join(SPEECH, 'ffmpeg'); rmSync(ffmpeg, { force: true });
  symlinkSync(run(PYTHON, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())']), ffmpeg);
}

const chosen = () => { try { return find(JSON.parse(readFileSync(CHOICE, 'utf8')).voice); } catch { return DEFAULT; } };

// ---- What one voice needs, and how its program is started ----
const KOKORO = { from: 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0', files: {
  'kokoro-v1.0.onnx': '7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5', 'voices-v1.0.bin': 'bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d' } };
// What each takes of the graphics card in MB, and how much its sound is turned up or down so that all are about as loud
// It stays loaded in the hours of config.json, and a quarter of an hour on both sides. At night the PC needs the memory more
const cardHours = () => { const { from, to } = readSettings(CONFIG).hours; return `${Math.max(0, clockHour(from) - .25)}-${Math.min(24, clockHour(to) + .25)}`; };
const NEED = { '0.6B': 4300, '1.7B': 6200 }, GAIN = { kokoro: 1.7, pocket: 1.3, qwen: 1.35 };
async function kokoroModel(dir) {
  for (const [name, sum] of Object.entries(KOKORO.files)) {
    if (existsSync(join(dir, name))) continue;
    long(`getting ${name}, ${/onnx/.test(name) ? 'about 325' : 'about 28'} MB`);
    const r = await fetch(`${KOKORO.from}/${name}`); if (!r.ok) throw new Error(`could not download ${name}: status ${r.status}`);
    const data = Buffer.from(await r.arrayBuffer()); if (createHash('sha256').update(data).digest('hex') !== sum) throw new Error(`${name} is not the file it should be`);
    writeAtomic(join(dir, name), data);
  }
}
const piperModel = name => { if (!['.onnx', '.onnx.json'].every(x => existsSync(join(VOICES, name + x)))) { long(`getting the voice ${name}, up to 115 MB`); run(PYTHON, ['-m', 'piper_tts.download_voices', '--download-dir', VOICES, name]); done(`downloaded ${name}`); } };
async function prepare(name, port = SPEAKS) {
  const v = TABLE[name]; piperModel(FALLBACK);
  if (v.engine === 'qwen' && !which('nvidia-smi') && !existsSync('/usr/lib/wsl/lib/nvidia-smi')) throw new Error(`${name} needs an NVIDIA graphics card with about 5 GB free. Without one, take a kokoro or pocket voice: ${script('speech')} --voices`);
  if (v.engine === 'piper') { piperModel(v.voice); return { python: PYTHON, args: ['-m', 'wyoming_piper', '--uri', `tcp://127.0.0.1:${port}`, '--data-dir', VOICES, '--download-dir', VOICES, '--voice', v.voice], env: [] }; }
  const dir = join(SPEECH, v.engine), venv = join(dir, 'venv'), python = join(venv, 'bin/python'), from = join(REPO, `service/speech/${v.engine}-requirements.txt`), want = readFileSync(from, 'utf8'), stamp = join(venv, 'talk-it-done-requirements.txt');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== want) {
    long(`getting the program for ${v.engine}, about ${{ kokoro: '0.2', pocket: '1', qwen: '6' }[v.engine]} GB on the disk, ${v.engine === 'qwen' ? '5 to 20' : 'up to 5'} minutes`);
    if (!existsSync(python)) run('uv', ['venv', '--quiet', '--python', '3.12', venv]);
    run('uv', ['pip', 'install', '--quiet', '-p', python, '--torch-backend', v.engine === 'pocket' ? 'cpu' : 'auto', '-r', from]); writeAtomic(stamp, want); done(`installed ${v.engine}`);
  }
  if (v.engine === 'kokoro') await kokoroModel(dir);
  if (v.engine === 'qwen') { if (!existsSync(join(HUB, `models--Qwen--Qwen3-TTS-12Hz-${v.model}-Base/refs/main`))) long(`getting the model of the voice, about ${{ '0.6B': '2.5', '1.7B': '4.5' }[v.model]} GB`); run(python, ['-c', `from huggingface_hub import snapshot_download; snapshot_download('Qwen/Qwen3-TTS-12Hz-${v.model}-Base')`]); }
  if (v.engine === 'pocket') run(python, ['-c', `from pocket_tts import TTSModel; TTSModel.load_model().get_state_for_audio_prompt('${v.voice}')`]);
  return { python, env: ['HF_HUB_OFFLINE=1', 'PYTHONUNBUFFERED=1'], args: [join(REPO, 'service/speech/voice.py'), '--engine', v.engine, '--voice', v.voice, '--name', name, '--port', String(port), '--piper', join(VOICES, `${FALLBACK}.onnx`), '--models', dir, '--gain', String(GAIN[v.engine]), ...(v.model ? ['--model', v.model, '--need', String(NEED[v.model]), '--rest', '0', '--hours', cardHours()] : []),
    ...(follows(name) && port === SPEAKS ? ['--follow', ASSISTANTS.map(a => `${a.id}=${a.voice}`).join(), '--choice', ASSISTANT] : [])] };      // not beside the one in use: there the user wants to hear this very voice
}
const speaksUnit = p => unit('text to speech', p.args, p.python, p.env);

// Waits until the voice is there and has said something. A busy PC is no reason to go back: Piper speaks until it is not
const WAITS = { 'card busy': 'the graphics card is free', 'too slow': 'this PC is less busy' };
async function works(name, port) {
  const own = TABLE[name].engine !== 'piper';
  const state = await until(`${name} to be ready`, async () => { const v = (await describe(port)).find(x => !own || x.name === name); return v && (!own || !/^(loading|resting)$/.test(v.version)) && (v.version || 'ready'); }, own ? 240_000 : 60_000);
  if (own && !WAITS[state] && state !== 'ready') throw new Error(`${name} does not work here: ${state}`);
  if (!(await speak(port) > .5)) throw new Error(`${name} made no sound`);
  return state;
}
async function change(name) {
  const [, speaks] = SPEECH_UNITS, file = unitFile(speaks);
  if (!existsSync(file)) throw new Error(`Talk It Done does not speak on this PC yet: run ${script('speech')} first`);
  const was = readFileSync(file, 'utf8'), start = text => { writeAtomic(file, text, 0o644); ctl('daemon-reload'); ctl('restart', speaks); }, p = await prepare(name);
  let state;
  try { start(speaksUnit(p)); state = await works(name, SPEAKS); }
  catch (err) {
    let back = 'the old voice is back'; try { start(was); await until('the old voice', () => speak(SPEAKS)); } catch (e) { back = `and the old voice did not come back either: ${e.message}`; }
    throw new Error(`${err.message}; ${back}`);
  }
  mkdirSync(CONFIG_DIR, { recursive: true, mode: 0o700 }); writeAtomic(CHOICE, `${JSON.stringify({ voice: name })}\n`);
  done(`Talk It Done speaks as ${name}${WAITS[state] ? `, once ${WAITS[state]}. Until then it is Piper` : ''}`);
  if (follows(name)) console.log('It follows the assistant that is chosen on the Show. This voice is for when none is, or its recording is missing.');
  if (!existsSync(HA_LOGIN)) return;
  // Home Assistant keeps the sound of what it said before, and would say the same words in the old voice
  try { const ha = await signIn(); try { await ha.call('tts', 'clear_cache', {}); } finally { await ha.out(); } }
  catch { console.log('Home Assistant did not clear what it had kept: sentences it said before may still come in the old voice.'); }
}
async function aside(name, port) {
  if (port === SPEAKS || port === HEARS || !(port > 1023 && port < 65536)) throw new Error('--port needs a free port, like 10201');
  const p = await prepare(name, port), child = spawn(p.python, p.args, { stdio: 'inherit', env: { ...process.env, HF_HUB_DISABLE_TELEMETRY: '1', ...Object.fromEntries(p.env.map(e => e.split('='))) } });
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => child.kill('SIGTERM'));
  const gone = new Promise(r => child.on('exit', r));
  try { done(`${name} answers on port ${port} (${await Promise.race([works(name, port), gone.then(() => { throw new Error('it ended'); })])}). Ctrl-C stops it`); } catch (err) { child.kill(); throw err; }
  await gone;
}

const HEARING = SPEECH_UNITS[0];
function hearing() {
  writeAtomic(unitFile(HEARING), unit('speech to text', [join(REPO, 'service/speech/hear.py'), '--uri', `tcp://127.0.0.1:${HEARS}`, '--data-dir', MODELS, '--download-dir', HUB, '--stt-library', 'onnx-asr', '--model', EARS, '--onnx-quantization', 'int8', '--language', 'en', ...existsSync(EARS_HERE) ? ['--local-files-only'] : []]), 0o644);
}
async function services() {
  const [, speaks] = SPEECH_UNITS; mkdirSync(dirname(unitFile(speaks)), { recursive: true });
  hearing();
  writeAtomic(unitFile(speaks), speaksUnit(await prepare(chosen())), 0o644);
  ctl('daemon-reload'); ctl('enable', '--quiet', ...SPEECH_UNITS); ctl('restart', ...SPEECH_UNITS);
}

async function home() {
  let ha = await signIn();
  const voice = (await ha.state('switch.talk_it_done_voice'))?.state === 'on'; await ha.out();
  run(process.execPath, [join(REPO, 'scripts/home-assistant.mjs')]); await answers(); done('restarted Home Assistant with its new settings');
  ha = await signIn();
  try {
    const have = await ha.entries('wyoming');             // Home Assistant would add the same one twice
    for (const [what, title, port] of [['speech to text', WHISPER, HEARS], ['text to speech', PIPER, SPEAKS]]) if (!have.some(e => title.test(e.title))) { await ha.add('wyoming', { host: '127.0.0.1', port }); done(`told Home Assistant about ${what}`); }
    const ids = async kind => (await ha.api('states')).map(s => s.entity_id).filter(i => i.startsWith(`${kind}.`)).sort();
    const stt = await until('Talk It Done\'s speech to text', async () => (await ids('stt')).length > 1 && (await ids('stt')).find(i => i.startsWith('stt.talk_it_done')));
    const tts = await until('text to speech', async () => (await ids('tts'))[0]);
    await assistant(ha, { stt_engine: stt, tts_engine: tts });
    done(`the assistant "${NAME}" is ready, and is the one a new Echo gets`);
    // A restart always switches voice off. This one was ours, so it goes back to how it was
    if (voice) { await until('the PC to be connected', async () => (await ha.state('sensor.talk_it_done_pc'))?.state === 'connected'); await ha.call('switch', 'turn_on', { entity_id: 'switch.talk_it_done_voice' }); done('switched voice on again, as it was'); }
  } finally { await ha.out(); }
}

async function remove() {
  const ha = (existsSync(HA_LOGIN) || address()) && await signInOr('the two entries of Wyoming, Whisper and Piper');
  if (ha) try {
    await assistant(ha, {}).catch(() => {});                 // typing to it goes on
    for (const e of await ha.entries('wyoming')) if (WHISPER.test(e.title) || PIPER.test(e.title)) { await ha.remove(e.entry_id); done(`took ${e.title} out of Home Assistant`); }
  } finally { await ha.out(); }
  for (const u of SPEECH_UNITS) if (existsSync(unitFile(u))) { systemctl('disable', '--now', u); rmSync(unitFile(u)); done(`stopped and removed ${u}`); }
  systemctl('daemon-reload'); console.log(`Kept: ${tilde(SPEECH)}, with the voices. Nothing in it is private.`);
}

// Without a Home Assistant on this PC they are for the page in the browser
const address = () => { try { return parse(readFileSync(CONFIG, 'utf8'), CONFIG).mqtt?.url; } catch { return null; } };
async function free() {
  for (const [u, port] of [[SPEECH_UNITS[0], HEARS], [SPEECH_UNITS[1], SPEAKS]]) if (await portOpen('127.0.0.1', port) && !systemctl('is-active', u).ok) throw new Error(`another program listens on port ${port} of this PC already, so nothing was changed. If it is a speech program for Home Assistant (Wyoming), the page in the browser asks that one, and you need nothing from here`);
}
function next() {
  const page = browserOf(), where = page ? `http://127.0.0.1:${page.port}` : 'the address that it prints';
  console.log(`\nNext: ${existsSync(CONFIG) ? '' : `${script('install')}, then `}${page ? `open ${where}` : `${script('screen')}, and open ${where}`}. Hold the button "Hold to talk" there and speak. The answer is read out.`);
  if (address()) console.log('Your Home Assistant on another computer does not use these two. It has its own: docs/home-assistant-setup.md, step 7');
  else console.log(`For an Echo Show, a phone or a headset: ${script('home-assistant')}, and then this again.`);
}

async function main() {
  const { values: opt } = parseArgs({ options: { remove: { type: 'boolean', default: false }, voices: { type: 'boolean', default: false }, voice: { type: 'string' }, port: { type: 'string' }, dry: { type: 'boolean', default: false }, hears: { type: 'boolean', default: false } } });
  if (opt.remove) return remove();
  if (opt.voices) { const wide = Math.max(...Object.keys(TABLE).map(n => n.length)); for (const [n, v] of Object.entries(TABLE)) console.log(`${n === chosen() ? '*' : ' '} ${n.padEnd(wide)}  ${v.about}`); return; }
  const name = opt.voice === undefined ? chosen() : find(opt.voice);
  if ((opt.dry || opt.port || opt.voice !== undefined) && !existsSync(PYTHON)) throw new Error(`the speech programs are not on this PC yet: run ${script('speech')} first`);
  if (opt.dry) { console.log(`\n${speaksUnit(await prepare(name))}\nNothing was changed: this is the service that ${name} would get.`); return; }
  if (opt.port) return aside(name, Number(opt.port));
  if (opt.voice !== undefined) return change(name);
  if (opt.hears) { await programs(); hearing(); ctl('daemon-reload'); ctl('restart', HEARING); await until('speech to text', () => portOpen('127.0.0.1', HEARS)); return done('started speech to text again'); }
  const uv = checkTool('uv'); if (uv.state === 'FAIL') throw new Error(`${uv.text}. ${uv.fix}`);
  const withHome = existsSync(HA_LOGIN); if (!withHome) await free();
  await programs(); await services();
  if (!existsSync(EARS_HERE)) long('speech to text gets its model, about 0.65 GB, one to fifteen minutes');
  await until('speech to text, which gets its model the first time. It goes on by itself: run this again in a while', () => portOpen('127.0.0.1', HEARS), 1_800_000); await until('text to speech', () => portOpen('127.0.0.1', SPEAKS)); done('started speech to text and text to speech, now and by itself from now on');
  if (withHome) await home(); else next();
}
main().catch(err => { console.error(`Stopped: ${err.message}`); process.exitCode = 1; });
