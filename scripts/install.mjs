// Puts Talk It Done on this PC: its config, the guard hook and the service. Safe to run again, and how an update is taken in.
//   scripts/install [--broker mqtt://host:1883] [--login <name>]... [--dry-run]
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { createSessions } from '../service/src/sessions.mjs';
import { DEFAULTS } from '../service/src/settings.mjs';
import { CONFIG, CONFIG_DIR, HOME, REPO, SCREEN_UNIT, STATE, UNIT, UNIT_FILE, browserOf, brokerUrl, checkClaude, checkInbound, checkNode, checkSessions, checkSystemd, checkTool, editSettings, hasHook, logins, parse, readSettings, screenUnit, script, settingsOf, systemctl, tilde, long, unitFile, which, withHook, writeAtomic } from './lib.mjs';

const say = text => console.log(text);
let dry = false, steps = 0;
function step(text, fn) {                               // every change goes through here, so a dry run cannot make one
  if (!dry) fn();
  steps++; say(`${dry ? 'Would ' : 'Done: '}${text}`);
}
function run(ok, what, detail) { if (!ok) throw new Error(`${what} failed:\n${detail}`); }
function folder(path) {
  if (!existsSync(path)) step(`create ${tilde(path)}`, () => mkdirSync(path, { recursive: true, mode: 0o700 }));
  else if ((statSync(path).mode & 0o777) !== 0o700) step(`close ${tilde(path)} to other users`, () => chmodSync(path, 0o700));
}

// The config with whatever is missing filled in. A secret or password that is there is never replaced.
function config(broker) {
  const was = existsSync(CONFIG) ? parse(readFileSync(CONFIG, 'utf8'), CONFIG) : {}, c = structuredClone(was);
  c.mqtt ??= {}; c.mqtt.url = broker || c.mqtt.url || null; c.mqtt.username ||= 'talkitdone'; c.mqtt.password ||= randomBytes(18).toString('hex');
  c.secret ||= randomBytes(32).toString('hex');
  if (!/^[0-9a-f]{64}$/.test(c.secret)) throw new Error(`the secret in ${tilde(CONFIG)} is not 64 digits of 0-9 and a-f. Delete that line, run this again, and give Home Assistant the new one`);
  c.wakeWord ??= DEFAULTS.wakeWord; c.wakeWords ??= DEFAULTS.wakeWords; c.hours ??= DEFAULTS.hours; c.aliases ??= {};
  return { c, changed: JSON.stringify(c) !== JSON.stringify(was) };
}

const quoted = path => `"${path.replace(/[\\"]/g, '\\$&').replace(/%/g, '%%')}"`;       // systemd reads \ " and %
function unit() {
  // In your shell's own order: a second, older tmux further back could not talk to the server the first one started
  const need = [process.execPath, which('tmux'), which('python3'), which('claude')].filter(Boolean).map(p => dirname(p)).concat('/usr/local/bin', '/usr/bin', '/bin');
  const path = [join(HOME, '.local/bin'), ...process.env.PATH.split(':').filter(d => need.includes(d)), ...need];
  return `# Written by ${script('install')}: run that again instead of editing this
[Unit]
Description=Talk It Done: speak to running Claude Code sessions through Home Assistant
After=network-online.target

[Service]
ExecStart=${quoted(process.execPath)} ${quoted(join(REPO, 'service/src/main.mjs'))}
Environment="PATH=${[...new Set(path)].join(':').replace(/%/g, '%%')}"
Restart=always
RestartSec=5
# A session it reopened runs in tmux, and must outlive this service
KillMode=process
# 78 = the config is wrong: trying again would not help
RestartPreventExitStatus=78

[Install]
WantedBy=default.target
`;
}

async function main() {
  const { values: opt } = parseArgs({ options: { broker: { type: 'string' }, login: { type: 'string', multiple: true, default: [] }, 'dry-run': { type: 'boolean', default: false } } });
  dry = opt['dry-run'];
  if (dry) say('Dry run: nothing is changed.');
  const broker = opt.broker === undefined ? null : brokerUrl(opt.broker);

  const needs = [checkNode(), checkSystemd(), checkClaude(), ...['python3', 'tmux'].map(t => ({ ...checkTool(t), later: true })), ...checkSessions(createSessions({ home: HOME })), ...logins().map(checkInbound).filter(Boolean)];
  for (const c of needs) if (c.state === 'FAIL') say(`${c.later ? 'Needed later, for voice' : 'Not ready'}: ${c.text}.\n           ${c.fix}`);
  if (needs.slice(0, 2).some(c => c.state === 'FAIL')) throw new Error('nothing was changed: the service cannot run without that');
  if (needs[2].state === 'FAIL' && which('claude')) throw new Error('nothing was changed: with this Claude Code the guard could not be relied on');

  // Look at every file before touching the first one. A login that has the hook already is brought up to date too.
  const { c, changed } = config(broker), named = opt.login.map(n => `.claude-${n}`);
  for (const l of ['.claude', ...named]) if (!/^\.claude[\w.-]*$/.test(l) || !existsSync(join(HOME, l))) throw new Error(`there is no login folder ~/${l}`);
  const targets = [...new Set(['.claude', ...named, ...logins().filter(l => { const t = readFileSync(settingsOf(l), 'utf8'); return t.includes('voice-hook.mjs') && hasHook(readSettings(settingsOf(l))); })])];
  for (const l of targets) editSettings(l, withHook, { dry: true });

  const lock = join(REPO, 'service/package-lock.json'), built = join(REPO, 'service/node_modules/.package-lock.json');
  if (!existsSync(built) || statSync(built).mtimeMs < statSync(lock).mtimeMs) step('run npm ci in service/', () => {
    long('npm gets the MQTT client, about 15 MB, less than a minute');
    const r = spawnSync('npm', ['ci', '--omit=dev'], { cwd: join(REPO, 'service'), encoding: 'utf8' });
    run(r.status === 0, 'npm ci', (r.stderr || r.error?.message || '').trim().split('\n').slice(-8).join('\n'));
  });

  folder(CONFIG_DIR); folder(STATE);
  if (changed) step(existsSync(CONFIG) ? `update ${tilde(CONFIG)}${broker ? `: the broker is ${broker}` : ''}` : `create ${tilde(CONFIG)} with a new secret and broker password`, () => writeAtomic(CONFIG, `${JSON.stringify(c, null, 2)}\n`));
  else if ((statSync(CONFIG).mode & 0o777) !== 0o600) step(`close ${tilde(CONFIG)} to other users`, () => chmodSync(CONFIG, 0o600));

  for (const l of targets) if (editSettings(l, withHook, { dry: true })) step(`put the hook in ${tilde(settingsOf(l))}${existsSync(settingsOf(l)) ? ', after a backup' : ''}`, () => editSettings(l, withHook));

  const text = unit(), ctl = (...args) => { const r = systemctl(...args); run(r.ok, `systemctl --user ${args.join(' ')}`, r.err); };
  if (!existsSync(UNIT_FILE) || readFileSync(UNIT_FILE, 'utf8') !== text) step(`write ${tilde(UNIT_FILE)}`, () => { mkdirSync(dirname(UNIT_FILE), { recursive: true }); writeAtomic(UNIT_FILE, text, 0o644); ctl('daemon-reload'); });
  if (systemctl('is-enabled', UNIT).out !== 'enabled') step('start the service by itself from now on', () => ctl('enable', UNIT));
  const browser = !!browserOf();                         // it may name an old Node, and it says less without a broker
  if (browser) step('restart the page in the browser', () => { writeAtomic(unitFile(SCREEN_UNIT), screenUnit('screen'), 0o644); ctl('daemon-reload'); ctl('restart', SCREEN_UNIT); });
  if (c.mqtt.url || browser) step('start the service, or restart it to take this in', () => ctl('restart', UNIT));
  if (!steps) say('Everything was in place already.');

  if (dry && !steps) return;
  say(dry ? '\nNext: run the same command without --dry-run.' : c.mqtt.url ? `\nNext: run ${script('doctor')}. It says what still needs doing, on this PC and in Home Assistant.`
    : `\n${browser ? 'You can use the page in the browser. An Echo, a phone or a headset needs' : 'The service is not started yet: it needs'} a Mosquitto broker beside Home Assistant.
Next, one of these:
${browser ? '' : `  In a browser on this PC: ${script('screen')} shows your sessions, and you type to them there. After ${script('speech')} you talk to them\n`}  No Home Assistant yet:  ${script('home-assistant')} runs both on this PC, and starts the service
  You have one:           give its broker a login named ${c.mqtt.username} (${script('doctor')} --copy-password puts the password on your clipboard),
                          then ${script('install')} --broker mqtt://<address of Home Assistant>:1883`);
}
main().catch(err => { console.error(`Stopped: ${err.message}`); process.exitCode = 1; });
