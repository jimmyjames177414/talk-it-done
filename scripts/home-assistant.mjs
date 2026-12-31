// Runs Home Assistant and its Mosquitto broker on this PC. Both listen on 127.0.0.1 only, so nothing else on the network
// reaches them. Needs no sudo. Safe to run again, and how an update is taken in.
// The first time it also makes Home Assistant's user, with a password only this PC knows, and connects the broker and Talk It Done to it.
//   scripts/home-assistant [--from <config folder>]     --from moves an existing configuration folder in, the first time
//   scripts/home-assistant --keep                       runs one from an earlier install whose login this PC no longer has: you have to know it
//   scripts/home-assistant --login                      asks for the login, when you made or changed it yourself
//   scripts/home-assistant --remove                     stops both and takes them out of systemd; their data stays
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { answers, assistant, firstUser, signIn, until } from './ha.mjs';
import { BROKER_PORT, CONFIG, HA_LOGIN, HA_PORT, HA_UNITS, HOME, REPO, SPEECH, checkTool, long, parse, script, systemctl, tilde, unitFile, which, writeAtomic } from './lib.mjs';

const ROOT = join(HOME, '.local/share/talk-it-done'), VENV = join(ROOT, 'venv'), PYTHON = join(VENV, 'bin/python'), DIR = join(ROOT, 'home-assistant');
const BROKER = join(ROOT, 'mosquitto'), FILES = join(BROKER, 'root'), TRIPLE = { x64: 'x86_64-linux-gnu', arm64: 'aarch64-linux-gnu' }[process.arch] || `${process.arch}-linux-gnu`;
const LIBS = [`usr/lib/${TRIPLE}`, `lib/${TRIPLE}`].map(d => join(FILES, d)).join(':');
// Mosquitto as the system has it, else the one unpacked here
const system = () => ['mosquitto', 'mosquitto_passwd'].map(n => which(n) || [`/usr/sbin/${n}`, `/usr/bin/${n}`].find(existsSync)), unpacked = [join(FILES, 'usr/sbin/mosquitto'), join(FILES, 'usr/bin/mosquitto_passwd')];
const STAMP = join(VENV, 'talk-it-done-requirements.txt');
// uninstall --purge deletes the login and keeps the folder. A Home Assistant made by this script then has a user whose password nobody knows
const lostLogin = () => { try { return !existsSync(HA_LOGIN) && parse(readFileSync(join(DIR, '.storage/onboarding'), 'utf8'), 'onboarding').data.done.includes('user'); } catch { return false; } };
const LOST = `there is a Home Assistant from an earlier install in ${tilde(DIR)}, and its login is gone from this PC (scripts/uninstall --purge deletes it). Nothing was changed.
  To begin anew:                 mv ${tilde(DIR)} ${tilde(DIR)}.old        and run this again
  If you know a login of it:     ${script('home-assistant')} --keep       then sign in, delete MQTT and Talk It Done under Settings, Devices & services, and run ${script('home-assistant')} --login`;
const own = () => existsSync(unpacked[0]), mosquitto = () => own() ? unpacked : system();
const done = text => console.log(`Done: ${text}`);
function run(cmd, args, opt = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opt });
  if (r.status !== 0) throw new Error(`${cmd} failed:\n${(r.stderr || r.stdout || r.error?.message || '').trim().split('\n').slice(-8).join('\n')}`);
  return r.stdout;
}
const ctl = (...args) => { const r = systemctl(...args); if (!r.ok) throw new Error(`systemctl --user ${args.join(' ')} failed:\n${r.err}`); };
const link = (target, path) => { if (lstatSync(path, { throwIfNoEntry: false })) return; mkdirSync(dirname(path), { recursive: true }); symlinkSync(target, path); done(`linked ${tilde(path)} to this repo`); };

function programs() {
  const want = readFileSync(join(REPO, 'ha/requirements.txt'), 'utf8'), stamp = STAMP;
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== want) {
    long(`getting Home Assistant and building two small parts of it, ${existsSync(PYTHON) ? 'only what is new' : 'about 1.3 GB on the disk, 5 to 15 minutes'}`);
    if (!existsSync(PYTHON)) run('uv', ['venv', '--quiet', '--python', '3.14', VENV]);
    run('uv', ['pip', 'install', '--quiet', '-p', PYTHON, '-r', join(REPO, 'ha/requirements.txt')]);
    writeAtomic(stamp, want); done(`installed Home Assistant ${/^homeassistant==(.*)$/m.exec(want)[1]}`);
  }
  if (!mosquitto().every(Boolean)) {                         // unpacked, not installed: the package would start its own service, and needs sudo
    if (!which('apt-get')) throw new Error('Mosquitto is missing. Install it with your package manager (Fedora: sudo dnf install mosquitto; Arch: sudo pacman -S mosquitto), then run this again');
    long('getting Mosquitto from your package sources, about 3 MB');
    const debs = join(BROKER, 'packages'); mkdirSync(debs, { recursive: true });
    const wants = run('apt-cache', ['depends', '--recurse', '--no-recommends', '--no-suggests', '--no-conflicts', '--no-breaks', '--no-replaces', '--no-enhances', 'mosquitto']).split('\n').filter(l => /^\w/.test(l)).map(l => l.replace(/:.*/, ''));
    const there = new Set(spawnSync('dpkg-query', ['-W', '-f', '${Package} ${db:Status-Status}\n'], { encoding: 'utf8' }).stdout.split('\n').filter(l => l.endsWith(' installed')).map(l => l.split(' ')[0]));
    run('apt-get', ['download', ...new Set(wants.filter(p => !there.has(p)))], { cwd: debs });
    for (const f of readdirSync(debs)) run('dpkg', ['-x', join(debs, f), FILES]);
    done('unpacked Mosquitto');
  }
}

function broker(config, login) {
  const env = { ...process.env, LD_LIBRARY_PATH: LIBS }, file = join(BROKER, 'passwords.new');
  writeAtomic(file, `${config.mqtt.username}:${config.mqtt.password}\nhomeassistant:${login.broker}\n`);
  run(mosquitto()[1], ['-U', file], own() ? { env } : {});               // turns the plain passwords into hashes
  renameSync(file, join(BROKER, 'passwords'));
  writeAtomic(join(BROKER, 'acl'), readFileSync(join(REPO, 'ha/mosquitto.acl'), 'utf8'));
  writeAtomic(join(BROKER, 'mosquitto.conf'), `# Written by ${script('home-assistant')}\nlistener ${BROKER_PORT} 127.0.0.1\nallow_anonymous false\npassword_file ${BROKER}/passwords\nacl_file ${BROKER}/acl\npersistence false\n`);
}

const CONFIGURATION = `# Written by scripts/home-assistant. Only what Talk It Done needs: default_config would also search the network for devices
# and keep a history of what was said.
homeassistant:
  name: Home
  internal_url: http://127.0.0.1:${HA_PORT}
  time_zone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}
frontend:
config:
lovelace:
  dashboards:
    talk-it-done:
      mode: yaml
      title: Talk It Done
      icon: mdi:account-voice
      show_in_sidebar: true
      filename: talk-it-done-dashboard.yaml
logger:
  default: warning
assist_pipeline:
${existsSync(join(SPEECH, 'ffmpeg')) ? `ffmpeg:
  ffmpeg_bin: ${join(SPEECH, 'ffmpeg')}
` : ''}`;
// Where Home Assistant listens is in its own storage, and only read from there once that exists
function listen() {
  const file = join(DIR, '.storage/http'), d = existsSync(file) ? parse(readFileSync(file, 'utf8'), file)
    : { version: 3, minor_version: 2, key: 'http', data: { stable: { cors_allowed_origins: ['https://cast.home-assistant.io'], login_attempts_threshold: -1, ip_ban_enabled: true, ssl_profile: 'intermediate_v6', use_x_frame_options: true, ssl_peer_certificate_remote: false, created_at: new Date().toISOString(), error: null, error_message: null }, yaml_migration_done: true } };
  Object.assign(d.data.stable, { server_port: HA_PORT, server_host: ['127.0.0.1'] }); d.data.pending = null;
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); writeAtomic(file, JSON.stringify(d, null, 2));
}

const unit = (what, exec, more = '') => `# Written by ${script('home-assistant')}: run that again instead of editing this
[Unit]
Description=Talk It Done: ${what}
After=network-online.target

[Service]
ExecStart=${exec}
${more}UMask=0077
Restart=always
RestartSec=5

[Install]
WantedBy=default.target
`;

function remove() {
  for (const u of HA_UNITS) if (existsSync(unitFile(u))) { systemctl('disable', '--now', u); rmSync(unitFile(u)); done(`stopped and removed ${u}`); }
  systemctl('daemon-reload');
  console.log(`Kept: ${tilde(ROOT)}. The folder home-assistant in it holds what you entered there, also an Amazon password if you added one. Delete it when you no longer want it.`);
}

// Asked for in the terminal, without showing the password, and tried before it is kept
async function login() {
  if (!process.stdin.isTTY) throw new Error('--login asks you something: run it in a terminal');
  const { createInterface } = await import('node:readline/promises'), { Writable } = await import('node:stream'); let quiet = false;
  const rl = createInterface({ input: process.stdin, output: new Writable({ write(chunk, _, next) { if (!quiet) process.stdout.write(chunk); next(); } }), terminal: true });
  const username = (await rl.question('Home Assistant user name: ')).trim(), ask = rl.question('Password (it does not show): '); quiet = true; const password = await ask; quiet = false; rl.close(); console.log();
  const was = existsSync(HA_LOGIN) ? parse(readFileSync(HA_LOGIN, 'utf8'), HA_LOGIN) : {};
  writeAtomic(HA_LOGIN, `${JSON.stringify({ ...was, username, password }, null, 2)}\n`);
  try { await (await signIn()).out(); done(`kept the login in ${tilde(HA_LOGIN)}, which only you can read`); } catch (err) { writeAtomic(HA_LOGIN, `${JSON.stringify(was, null, 2)}\n`); throw err; }
}

async function main() {
  const { values: opt } = parseArgs({ options: { from: { type: 'string' }, login: { type: 'boolean', default: false }, keep: { type: 'boolean', default: false }, remove: { type: 'boolean', default: false } } });
  if (opt.remove) return remove();
  if (opt.login) return login();
  const uv = checkTool('uv'); if (uv.state === 'FAIL') throw new Error(`${uv.text}. ${uv.fix}`);
  if (!existsSync(CONFIG)) throw new Error(`the broker needs the login that ${script('install')} makes: run that first, then this again`);
  if (opt.from && existsSync(DIR)) throw new Error(`${tilde(DIR)} is there already, so nothing was moved`);
  if (!opt.keep && lostLogin()) throw new Error(LOST);
  const cxx = checkTool('c++'); if (cxx.state === 'FAIL' && !existsSync(STAMP)) throw new Error(`${cxx.text}. ${cxx.fix}, and run this again`);
  mkdirSync(ROOT, { recursive: true, mode: 0o700 });
  programs();

  const config = parse(readFileSync(CONFIG, 'utf8'), CONFIG), login = existsSync(HA_LOGIN) ? parse(readFileSync(HA_LOGIN, 'utf8'), HA_LOGIN) : { broker: randomBytes(18).toString('hex') };
  writeAtomic(HA_LOGIN, `${JSON.stringify(login, null, 2)}\n`);
  for (const u of [...HA_UNITS].reverse()) if (existsSync(unitFile(u))) systemctl('stop', u);
  if (opt.from) { renameSync(opt.from, DIR); done(`moved ${opt.from} to ${tilde(DIR)}`); }
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  writeAtomic(join(DIR, 'configuration.yaml'), CONFIGURATION); listen(); broker(config, login);
  link(join(REPO, 'ha/custom_components/talk_it_done'), join(DIR, 'custom_components/talk_it_done')); link(join(REPO, 'ha/dashboard.yaml'), join(DIR, 'talk-it-done-dashboard.yaml'));

  const [mqtt, ha] = HA_UNITS;
  writeAtomic(unitFile(mqtt), unit('its message broker', `"${mosquitto()[0]}" -c "${join(BROKER, 'mosquitto.conf')}"`, own() ? `Environment="LD_LIBRARY_PATH=${LIBS}"\n` : ''), 0o644);
  writeAtomic(unitFile(ha), unit('Home Assistant', `"${PYTHON}" -m homeassistant -c "${DIR}"`).replace('After=network-online.target', `After=network-online.target ${mqtt}`), 0o644);
  ctl('daemon-reload'); ctl('enable', '--quiet', ...HA_UNITS); ctl('restart', ...HA_UNITS); done('started the broker and Home Assistant, now and by itself from now on');

  long('Home Assistant starts, the first time for about a minute');
  await answers();
  const password = randomBytes(15).toString('base64url');
  if (await firstUser('home', password)) { Object.assign(login, { username: 'home', password }); writeAtomic(HA_LOGIN, `${JSON.stringify(login, null, 2)}\n`); done('made the Home Assistant user "home", with a password only this PC knows'); }
  if (!login.password) return console.log(`\nNext: Home Assistant (http://127.0.0.1:${HA_PORT}) has a user already, and this PC does not have the login. ${script('home-assistant')} --login asks for it, then run this again.`);
  const api = await signIn();
  try {
    if (!(await api.entries('mqtt')).length) { await api.add('mqtt', { broker: '127.0.0.1', port: BROKER_PORT, username: 'homeassistant', password: login.broker, other_settings: { set_client_cert: false, set_ca_cert: 'off' } }); done('Home Assistant is connected to the broker'); }
    if (!(await api.entries('talk_it_done')).length) { await until('Home Assistant to find Talk It Done', () => api.add('talk_it_done', { secret: config.secret }).then(() => true)); done('Home Assistant knows Talk It Done, and its secret'); }
    // For typing to it in Home Assistant, before there is any speech. scripts/speech gives it ears and a voice
    if ((await until('Talk It Done in Home Assistant', async () => ({ id: await assistant(api) }))).id) done('made the assistant "Talk It Done": you can type to it already');
  } finally { await api.out(); }
  const url = `mqtt://127.0.0.1:${BROKER_PORT}`;
  if (config.mqtt.url !== url) { run(process.execPath, [join(REPO, 'scripts/install.mjs'), '--broker', url]); done(`started the service, with the broker at ${url}`); }
  console.log(`\nHome Assistant: http://127.0.0.1:${HA_PORT}, user "${login.username}". ${script('doctor')} --copy-ha-password puts its password on your clipboard.\nNext: try it by typing, docs/try-it.md. Then ${script('speech')} for an Echo Show or a headset, or docs/home-assistant-setup.md for an Echo that still has Alexa.`);
}
main().catch(err => { console.error(`Stopped: ${err.message}`); process.exitCode = 1; });
