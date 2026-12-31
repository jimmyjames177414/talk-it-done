// A Bluetooth headset at this PC as a second microphone beside the Show: docs/headset.md. Its service listens on 127.0.0.1 only,
// and installs nothing on Windows. Safe to run again. Home Assistant restarts, so the Show hears nothing for about a minute.
// It is off until this is run: nothing else in Talk It Done touches a microphone of this PC. WSL only.
//   scripts/headset --name "WH-1000"     a part of the name Windows shows for it is enough; more than one --name for more than one headset
//   scripts/headset --remove             takes it out again
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, statfsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { answers, signIn, signInOr, until } from './ha.mjs';
import { CONFIG, HA_LOGIN, HEADSET, HEADSET_HOME, HEADSET_STATE, HEADSET_UNIT, HOME, REPO, SHOW, SPEECH, SPEECH_UNITS, STATE, UNIT, WSL, parse, portOpen, script, systemctl, tilde, unitFile, writeAtomic } from './lib.mjs';

const HOST = '127.0.0.1', PORT = 16701, HEARS = 10300, SPEAKER = 'select.talk_it_done_spare_speaker', VOICE = 'switch.talk_it_done_voice';
const PYTHON = join(SPEECH, 'venv/bin/python'), WINDOWS = process.env.TALK_IT_DONE_WINDOWS_PYTHON || windowsPython();
const LIB = join(HEADSET_HOME, 'lib'), WIN = join(HEADSET_HOME, 'win'), MODEL = join(HEADSET_HOME, 'model'), SRC = join(REPO, 'service/headset');
// sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01, from the releases of k2-fsa/sherpa-onnx, tag kws-models. Apache 2.0
const FROM = join(HOME, '.cache/talk-it-done-headset/model'), PART = 'epoch-12-avg-2-chunk-16-left-64.int8.onnx', FILES = [`encoder-${PART}`, `decoder-${PART}`, `joiner-${PART}`, 'tokens.txt'], SUM = '1e721676515b';
const DESK = 'ha/custom_components/talk_it_done', USED = join(HOME, '.local/share/talk-it-done/home-assistant/custom_components/talk_it_done'), ROOM_MB = Number(process.env.TALK_IT_DONE_ROOM_MB) || 1000;
const KWS = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01.tar.bz2';
// Where the Python of Windows is, as WSL sees it. Windows itself says it, whatever its language and whoever its user is
function windowsPython() {
  const r = spawnSync('py.exe', ['-3.14', '-c', 'import sys; print(sys.executable)'], { encoding: 'utf8', timeout: 20_000, cwd: existsSync('/mnt/c') ? '/mnt/c' : '/' }), path = r.status === 0 ? r.stdout.trim() : '';
  return path ? spawnSync('wslpath', ['-u', path], { encoding: 'utf8' }).stdout?.trim() || '' : '';
}
const done = text => console.log(`Done: ${text}`);
const read = file => existsSync(file) ? parse(readFileSync(file, 'utf8'), file) : null;
const save = (file, d, mode) => writeAtomic(file, `${JSON.stringify(d, null, 2)}\n`, mode);
// headset.json also says what an install that broke off still owes: voice, to be switched on again, and restart, of Talk It Done
const note = more => save(HEADSET, { ...read(HEADSET), ...more });
const ctl = (...args) => { const r = systemctl(...args); if (!r.ok) throw new Error(`systemctl --user ${args.join(' ')} failed:\n${r.err}`); };
function run(cmd, args, env = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error(`${cmd} failed:\n${(r.stderr || r.stdout || r.error?.message || '').trim().split('\n').slice(-8).join('\n')}`);
}
const satellites = async ha => (await ha.ws({ type: 'config/entity_registry/list' })).filter(e => e.platform === 'wyoming' && e.entity_id.startsWith('assist_satellite.'));

function programs() {
  mkdirSync(MODEL, { recursive: true, mode: 0o700 });
  // The Windows ones are made in memory: drive C: has little room, and the Linux disk grows into it
  for (const [dir, list, more, env] of [[LIB, 'requirements.txt', ['--python', PYTHON]], [WIN, 'windows-requirements.txt', ['--python-platform', 'windows', '--python-version', '3.14', '--only-binary', ':all:', '--no-cache'], { TMPDIR: '/dev/shm' }]]) {
    const want = readFileSync(join(SRC, list), 'utf8'), stamp = join(dir, 'talk-it-done-requirements.txt');
    if (existsSync(stamp) && readFileSync(stamp, 'utf8') === want) continue;
    rmSync(dir, { recursive: true, force: true }); run('uv', ['pip', 'install', '--quiet', '--target', dir, ...more, '-r', join(SRC, list)], env); writeAtomic(stamp, want); done(`installed what ${dir === WIN ? 'the Windows program' : 'the wake word'} needs`);
  }
  const good = dir => FILES.every(f => existsSync(join(dir, f))) && createHash('sha256').update(readFileSync(join(dir, FILES[0]))).digest('hex').startsWith(SUM);
  if (!good(MODEL)) {
    if (!good(FROM)) {
      const dir = dirname(FROM), pack = join(dir, 'model.tar.bz2'); mkdirSync(FROM, { recursive: true, mode: 0o700 });
      run('curl', ['-fsSL', '-o', pack, KWS]); run('tar', ['-xjf', pack, '-C', FROM, '--strip-components=1']); rmSync(pack, { force: true });
      if (!good(FROM)) throw new Error('the wake word model that was downloaded is not the one it should be'); done('downloaded the wake word model');
    }
    for (const f of FILES) copyFileSync(join(FROM, f), join(MODEL, f)); done('copied the wake word model');
  }
}

function service() {
  mkdirSync(STATE, { recursive: true, mode: 0o700 });
  const args = [join(SRC, 'headset.py'), '--port', PORT, '--stt-port', HEARS, '--model', MODEL, '--config', HEADSET, '--status', HEADSET_STATE, '--python', WINDOWS, '--packages', WIN];
  writeAtomic(unitFile(HEADSET_UNIT), `# Written by ${script('headset')}: run that again instead of editing this
[Unit]
Description=Talk It Done: a Bluetooth headset as a second microphone
After=${SPEECH_UNITS[0]}

[Service]
ExecStart="${PYTHON}" ${args.map(a => `"${String(a).replace(/[\\"]/g, '\\$&').replace(/%/g, '%%')}"`).join(' ')}
Environment="PYTHONPATH=${LIB}"
Environment=PYTHONDONTWRITEBYTECODE=1
UMask=0077
CPUWeight=50
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
`, 0o644);
  ctl('daemon-reload'); ctl('enable', '--quiet', HEADSET_UNIT); ctl('restart', HEADSET_UNIT);
}

// The service has to know what an answer that waits is, and reads config.json when it starts; a request that is being answered would lose its way back
async function restart() {
  if (!read(HEADSET)?.restart) return;
  if (systemctl('is-active', UNIT).ok) {
    await until('the open requests to be answered', () => !Object.keys(read(join(STATE, 'state.json'))?.asked || {}).length, 300_000);
    ctl('restart', UNIT); done('restarted Talk It Done with its new setting');
  }
  note({ restart: undefined });
}
// A restart of Home Assistant always switches Voice off: it goes back to how it was
async function voiceBack() {
  if (!read(HEADSET)?.voice) return;
  await answers(); const ha = await signIn();
  try { await until('the PC to be connected', async () => (await ha.state('sensor.talk_it_done_pc'))?.state === 'connected'); await ha.call('switch', 'turn_on', { entity_id: VOICE }); note({ voice: undefined }); done('switched voice on again, as it was'); } finally { await ha.out(); }
}

async function install() {
  if (!existsSync(PYTHON) || !SPEECH_UNITS.every(u => existsSync(unitFile(u)))) throw new Error(`the speech programs are not on this PC yet: run ${script('speech')} first`);
  if (!WSL && !process.env.TALK_IT_DONE_WINDOWS_PYTHON) throw new Error('the headset works in WSL only: its microphone is opened by a program in Windows');
  if (!WINDOWS || !existsSync(WINDOWS)) throw new Error('Python 3.14 for Windows is missing. Install it from https://www.python.org/downloads/windows/, with the launcher "py", or set TALK_IT_DONE_WINDOWS_PYTHON to its python.exe');
  const names = opt.name || read(HEADSET)?.headsets; if (!names?.length) throw new Error('say which headset: scripts/headset --name "a part of the name Windows shows for it"');
  let used; try { used = realpathSync(USED); } catch { throw new Error(`Home Assistant is not on this PC yet: run ${script('home-assistant')} first`); }
  if (used !== realpathSync(join(REPO, DESK))) throw new Error(`Home Assistant takes Talk It Done from ${tilde(used)}, not from ${tilde(REPO)}. Run scripts/headset there`);
  const disk = statfsSync(dirname(WINDOWS)), free = Math.floor(disk.bavail * disk.bsize / 1e6);
  if (free < ROOM_MB) throw new Error(`the Windows disk has ${free} MB free, and ${ROOM_MB} are needed: the disk of Linux grows into it. Make room, then run this again`);
  programs();
  save(HEADSET, { ...read(HEADSET), headsets: names });
  service(); await until('the headset service', () => portOpen(HOST, PORT)); done('started the headset service, now and by itself from now on');

  // Home Assistant takes in how two that hear the same words are told apart
  let ha = await signIn(); try { if ((await ha.state(VOICE))?.state === 'on') note({ voice: true }); } finally { await ha.out(); }
  try {
    run(process.execPath, [join(REPO, 'scripts/home-assistant.mjs')]); await answers(); done('restarted Home Assistant');
    ha = await signIn();
    try {
      const [mine, ...more] = await ha.at('wyoming', HOST, PORT); for (const e of more) await ha.remove(e);
      const before = await until('Home Assistant to know its satellites', async () => { const l = (await satellites(ha)).filter(e => !more.includes(e.config_entry_id)); return (!existsSync(SHOW) || l.some(e => e.config_entry_id !== mine)) && l; });
      if (!mine) await ha.add('wyoming', { host: HOST, port: PORT });
      const entity = await until('the headset in Home Assistant', async () => (await satellites(ha)).find(e => mine ? e.config_entry_id === mine : !before.some(b => b.entity_id === e.entity_id))?.entity_id);
      if (read(HEADSET).entity !== entity) { note({ entity, restart: true }); done(`Home Assistant uses it as ${entity}`); }
      await voiceBack();
      // Taps on the Show are answered there, also when the headset was used last
      const show = before.find(e => e.entity_id !== entity)?.entity_id, config = read(CONFIG);
      if (show && !config.show) { note({ show, restart: true }); save(CONFIG, { ...config, show }, statSync(CONFIG).mode & 0o777); }
      await restart();
      if (show && (await ha.state(SPEAKER))?.state !== show) console.log(`      The spare speaker is not the Show. It says what no Echo asked for: choose it in the dashboard.`);
    } finally { await ha.out(); }
  } finally { await voiceBack().catch(err => console.error(`Voice is still off: ${err.message}. Switch it on in the dashboard, or run this again`)); }
  console.log('\nNext: connect the headset in Windows, wait for two rising tones, and say "Computer, what sessions are running?"');
}

async function remove() {
  const own = read(HEADSET), unit = existsSync(unitFile(HEADSET_UNIT));
  // First of all, and also without Home Assistant: afterwards nothing uses the microphone any more
  if (unit) { systemctl('disable', '--now', HEADSET_UNIT); rmSync(unitFile(HEADSET_UNIT)); systemctl('daemon-reload'); done('stopped and removed its service'); }
  if (existsSync(HA_LOGIN) && (own || unit)) {
    const ha = await signInOr('the entry of the headset under Wyoming');
    try { for (const e of await ha?.at('wyoming', HOST, PORT) || []) { await ha.remove(e); done('took the headset out of Home Assistant'); } } finally { await ha?.out(); }
  }
  const config = read(CONFIG);
  if (own?.show && config?.show === own.show) { const { show, ...rest } = config; note({ restart: true }); save(CONFIG, rest, statSync(CONFIG).mode & 0o777); }
  await restart();
  for (const p of [HEADSET, HEADSET_STATE, HEADSET_HOME]) rmSync(p, { recursive: true, force: true });
  console.log(`The headset is out; the Show and ${tilde(CONFIG)} are as they were. Kept: the model it was installed from, ${tilde(FROM)}, 5 MB.`);
}

const { values: opt } = parseArgs({ options: { name: { type: 'string', multiple: true }, remove: { type: 'boolean', default: false } } });
(opt.remove ? remove() : install()).catch(err => { console.error(`Stopped: ${err.message}`); process.exitCode = 1; });
