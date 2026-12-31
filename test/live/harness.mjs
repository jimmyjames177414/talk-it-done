// Throwaway Claude Code sessions for live tests: a private tmux server, a scratch folder, only Talk It Done's own hook,
// and a scratch state folder, so nothing here touches the user's sessions or the installed service.
// They use your login and your plan, and their names start with "talk-probe-". Nothing is ever sent to a session that this file did not start.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { EVENTS, entry } from '../../scripts/lib.mjs';
import { createClaude } from '../../service/src/claude.mjs';
import { createSessions } from '../../service/src/sessions.mjs';

export const ROOT = process.env.TALK_IT_DONE_LIVE || join(homedir(), '.cache/talk-it-done-live');       // TALK_IT_DONE_LIVE: another place for all it writes, such as /dev/shm
export const HOOK = resolve(import.meta.dirname, '../../hooks/voice-hook.mjs');
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function until(what, fn, ms = 40_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) { const v = await fn(); if (v) return v; }
  throw new Error(`timed out waiting for ${what}`);
}
export function hookSettings(node) {
  return Object.fromEntries(EVENTS.map(e => [e, [entry(e, HOOK, node)]]));                 // what scripts/install writes
}

// real: with the user's own settings, hooks and model as well, as an ordinary session has them
export async function start(label, { mode = 'bypassPermissions', hooks = true, node = undefined, real = false, state, env = {}, prefix = 'talk-probe-' } = {}) {
  mkdirSync(ROOT, { recursive: true, mode: 0o700 });
  const dir = mkdtempSync(join(ROOT, `${label}-`)), work = join(dir, 'work');
  state ??= join(dir, 'state');
  for (const d of [work, join(state, 'voice'), join(state, 'follow')]) mkdirSync(d, { recursive: true, mode: 0o700 });
  writeFileSync(join(work, 'notes.txt'), 'The secret word is marmalade.\n');
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ crossSessionInbound: 'accept', skipDangerousModePermissionPrompt: true, ...(hooks ? { hooks: hookSettings(node) } : {}) }));
  const name = `${prefix}${label}-${randomBytes(3).toString('hex')}`, sock = join(dir, 't.sock');
  const tmux = (...a) => execFileSync('tmux', ['-S', sock, ...a], { encoding: 'utf8' });
  const drop = Object.keys(process.env).filter(k => /^CLAUDE/.test(k)).flatMap(k => ['-u', k]);
  tmux('new-session', '-d', '-x', '160', '-y', '50', '-s', 's', '-c', work, 'env', ...drop, `TALK_IT_DONE_STATE=${state}`, ...Object.entries(env).map(e => e.join('=')),
    'claude', '--name', name, ...(real ? [] : ['--model', 'haiku', '--setting-sources', 'project']), '--settings', join(dir, 'settings.json'), '--permission-mode', mode);
  const screen = () => tmux('capture-pane', '-p', '-t', 's');
  const sessions = join(homedir(), '.claude/sessions');
  const reg = () => { for (const f of readdirSync(sessions)) if (f.endsWith('.json')) try { const d = JSON.parse(readFileSync(join(sessions, f), 'utf8')); if (d.name === name) return d; } catch {} };
  await until('the session to start', () => { if (/Trust this folder/.test(screen())) { tmux('send-keys', '-t', 's', 'Down', 'Enter'); return false; } return reg(); });
  await sleep(1500);
  const id = reg().sessionId;
  const s = {
    id, name, dir, work, state, screen, reg, tmux,
    async type(text) { tmux('send-keys', '-t', 's', '-l', text); await sleep(400); tmux('send-keys', '-t', 's', 'Enter'); },
    key: (...k) => tmux('send-keys', '-t', 's', ...k),
    // What the service does: the voice record first, then the message
    async speak(text, voiceMode = 'supervised', sure) {
      const vid = randomBytes(8).toString('hex');
      writeFileSync(join(state, 'voice', `${id}.json`), JSON.stringify({ id: vid, mode: voiceMode, sentAt: Date.now(), sure }));
      writeFileSync(join(state, 'follow', id), '');
      createSessions().send({ id, pid: reg().pid, root: '.claude', cwd: work }, `[Talk It Done voice ${vid}] ${text}`);
      return vid;
    },
    restrain: () => createClaude({ state }).restrain(id),
    has: f => existsSync(join(work, f)),
    asking: () => /Do you want to (proceed|create|make)|requires confirmation/.test(screen()),
    idle: () => ['idle', 'shell'].includes(reg()?.status),     // shell: only a background job is running
    async settled(ms) { await sleep(1500); await until('the turn to end', () => s.idle(), ms); await sleep(700); },
    events: () => existsSync(join(state, 'events')) ? readdirSync(join(state, 'events')).sort().map(f => JSON.parse(readFileSync(join(state, 'events', f), 'utf8'))) : [],
    stop() { try { tmux('kill-server'); } catch {} },
  };
  return s;
}
// The parts around the service, for tests that run the real one: a broker with two logins, and a home folder in which only the throwaway
// sessions are registered, so that the service cannot see, let alone reach, any other. sessions: what the test calls them -> what start() gave
export async function rig(sessions, state, { port = 20000 + Math.floor(Math.random() * 20000) } = {}) {
  const net = await import('node:net'), { spawn } = await import('node:child_process');
  const dir = mkdtempSync(join(ROOT, 'rig-')), secret = randomBytes(32).toString('hex'), home = join(dir, 'home'), from = join(homedir(), '.claude'), to = join(home, '.claude');
  mkdirSync(join(to, 'sessions'), { recursive: true }); symlinkSync(join(from, 'projects'), join(to, 'projects'));
  for (const s of Object.values(sessions)) for (const f of readdirSync(join(from, 'sessions'))) if (f.startsWith(`${s.reg().pid}.`)) symlinkSync(join(from, 'sessions', f), join(to, 'sessions', f));
  // The real Mosquitto with the access list this repo ships, plus one more device that may use every topic
  const M = process.env.TALK_IT_DONE_MOSQUITTO || join(homedir(), '.local/share/talk-it-done/mosquitto/root/usr'), env = { ...process.env, LD_LIBRARY_PATH: `${M}/lib/x86_64-linux-gnu:${M}/../lib/x86_64-linux-gnu` };
  const pass = Object.fromEntries(['talkitdone', 'homeassistant', 'lamp'].map(u => [u, randomBytes(9).toString('hex')]));
  writeFileSync(join(dir, 'passwords'), '', { mode: 0o600 });
  for (const [u, p] of Object.entries(pass)) execFileSync(`${M}/bin/mosquitto_passwd`, ['-b', join(dir, 'passwords'), u, p], { env });
  writeFileSync(join(dir, 'acl'), `${readFileSync(resolve(import.meta.dirname, '../../ha/mosquitto.acl'), 'utf8')}\nuser lamp\ntopic readwrite #\n`, { mode: 0o600 });
  writeFileSync(join(dir, 'mosquitto.conf'), `listener ${port} 127.0.0.1\nallow_anonymous false\npassword_file ${dir}/passwords\nacl_file ${dir}/acl\npersistence false\n`);
  let broker;
  const brokerUp = async () => { broker = spawn(`${M}/sbin/mosquitto`, ['-c', join(dir, 'mosquitto.conf')], { env, stdio: 'ignore' }); await until('Mosquitto', () => new Promise(r => { const c = net.connect(port, '127.0.0.1', () => { c.destroy(); r(true); }); c.on('error', () => r(false)); }), 5000); };
  const brokerDown = () => new Promise(r => { broker.once('exit', r); broker.kill('SIGTERM'); });
  await brokerUp();
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ secret, mqtt: { url: `mqtt://127.0.0.1:${port}`, username: 'talkitdone', password: pass.talkitdone }, aliases: Object.fromEntries(Object.entries(sessions).map(([name, s]) => [name, s.name])) }), { mode: 0o600 });
  let child, journal = '';
  const serviceUp = () => { child = spawn('node', [resolve(import.meta.dirname, '../../service/src/main.mjs')], { env: { ...process.env, TALK_IT_DONE_TEST: '1', TALK_IT_DONE_STATE: state, TALK_IT_DONE_CONFIG: join(dir, 'config.json'), HOME: home } }); for (const o of [child.stdout, child.stderr]) o.on('data', d => { journal += d; }); };
  const serviceDown = sig => new Promise(r => { child.once('exit', r); child.kill(sig); });
  serviceUp();
  return { port, secret, pass, dir, state, brokerUp, brokerDown, serviceUp, serviceDown, journal: () => journal, async stop() { await serviceDown('SIGTERM'); await brokerDown(); } };
}
const results = [];
export function check(name, ok, detail = '') { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`); }
export async function run(label, opts, body) {
  const s = await start(label, opts);
  try { await body(s); } catch (e) { check(`${label}: ${e.message}`, false, s.screen().split('\n').filter(l => l.trim()).slice(-14).join('\n      ')); }
  finally { s.stop(); }
  process.exitCode = results.every(Boolean) && results.length ? 0 : 1;
}
