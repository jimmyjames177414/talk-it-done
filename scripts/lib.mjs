// What install, uninstall and doctor share: where things live, the checks two of them make, and a careful way to edit
// settings.json, which belongs to Claude Code and which other programs write to as well.
import { spawnSync } from 'node:child_process';
import { accessSync, chmodSync, constants, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODE } from '../service/src/browser.mjs';
import { CLAUDE_FROM, tooOld } from '../service/src/claude.mjs';

export const HOME = homedir(), REPO = join(fileURLToPath(import.meta.url), '../..'), HOOK = join(REPO, 'hooks/voice-hook.mjs');
export const STATE = join(HOME, '.local/state/talk-it-done'), BACKUP = join(STATE, 'backup');
export const CONFIG_DIR = join(HOME, '.config/talk-it-done'), CONFIG = join(CONFIG_DIR, 'config.json');
export const unitFile = name => join(HOME, '.config/systemd/user', name), UNIT = 'talk-it-done.service', UNIT_FILE = unitFile(UNIT);
// Only when Home Assistant runs on this PC too: scripts/home-assistant
export const HA_UNITS = ['talk-it-done-broker.service', 'talk-it-done-home-assistant.service'], HA_LOGIN = join(CONFIG_DIR, 'home-assistant.json');
// Only for an Echo without Alexa: scripts/speech, and scripts/show once it is unlocked
export const SPEECH = join(HOME, '.local/share/talk-it-done/speech'), SPEECH_UNITS = ['talk-it-done-hears.service', 'talk-it-done-speaks.service'];
export const SHOW = join(CONFIG_DIR, 'show.json'), SCREEN = join(CONFIG_DIR, 'screen.json'), SCREEN_UNIT = 'talk-it-done-screen.service';      // scripts/show
// Only for a headset at this PC: scripts/headset
export const HEADSET = join(CONFIG_DIR, 'headset.json'), HEADSET_UNIT = 'talk-it-done-headset.service', HEADSET_HOME = join(HOME, '.local/share/talk-it-done/headset'), HEADSET_STATE = join(STATE, 'headset.json');
// Home Assistant and its broker on this PC. Other ports, when one of these is taken: set the name before scripts/home-assistant, and keep it set
export const HA_PORT = Number(process.env.TALK_IT_DONE_HA_PORT) || 8123, BROKER_PORT = Number(process.env.TALK_IT_DONE_BROKER_PORT) || 1883;
export const WSL = !!process.env.WSL_DISTRO_NAME || (() => { try { return /microsoft/i.test(readFileSync('/proc/version', 'utf8')); } catch { return false; } })();

export const tilde = p => p.startsWith(`${HOME}/`) ? `~${p.slice(HOME.length)}` : p;
export const script = name => tilde(join(REPO, 'scripts', name));
// Said before each step that is silent for long. What was stopped goes on from there the next time
export const long = text => console.log(`Now: ${text}. It is silent meanwhile. If it stops, run the same command again.`);
export const systemctl = (...args) => { const r = spawnSync('systemctl', ['--user', ...args], { encoding: 'utf8' }); return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || r.error?.message || '').trim() }; };
export const portOpen = (host, port) => new Promise(r => {
  const c = connect({ host, port, timeout: 3000 }), end = ok => { c.destroy(); r(ok); };
  c.on('connect', () => end(true)); c.on('timeout', () => end(false)); c.on('error', () => end(false));
});
// Does this PC hold a connection to it? The Show takes one voice connection at a time: while Home Assistant, on this PC, has it,
// a second one gets no answer. Home Assistant drops it within seconds when the Show is gone.
export function connected(host, port, table = '/proc/net/tcp') {
  const hex = (n, w) => Number(n).toString(16).toUpperCase().padStart(w, '0'), there = `${host.split('.').reverse().map(n => hex(n, 2)).join('')}:${hex(port, 4)}`;
  try { return readFileSync(table, 'utf8').split('\n').some(l => { const [, , remote, state] = l.trim().split(/\s+/); return remote === there && state === '01'; }); } catch { return false; }
}
export function which(name) {
  for (const dir of (process.env.PATH || '').split(':').filter(Boolean)) try { const p = join(dir, name); accessSync(p, constants.X_OK); if (statSync(p).isFile()) return p; } catch {}
  return null;
}
// JSON.parse puts a piece of the text into its message, and these files hold secrets: say where it broke, not what it says
export function parse(text, file) {
  try { return JSON.parse(text); }
  catch (err) { throw new Error(`${tilde(file)} is not valid JSON${/ at position \d+(?: \(line \d+ column \d+\))?/.exec(err.message)?.[0] || ''}`); }
}
export function writeAtomic(path, text, mode = 0o600) {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode }); chmodSync(tmp, mode);               // the umask may have taken bits off
  renameSync(tmp, path);
}

// ---- The page, on an Echo Show (scripts/show) or in a browser on this PC (scripts/screen): the same program, on one of the two ----
export const screenUnit = by => `# Written by ${script(by)}: run that again instead of editing this
[Unit]
Description=Talk It Done: the Show's screen

[Service]
ExecStart="${process.execPath}" "${join(REPO, 'service/src/screen.mjs')}"
Restart=always
RestartSec=30
# 78 = the config is wrong: trying again would not help
RestartPreventExitStatus=78

[Install]
WantedBy=default.target
`;
export const browserOf = () => existsSync(SCREEN) ? parse(readFileSync(SCREEN, 'utf8'), SCREEN).browser || null : null;
// Takes it out of the browser. A Show that is still connected has the page again. -> was it in a browser?
export function dropBrowser() {
  if (!browserOf()) return false;
  const { browser, ...left } = parse(readFileSync(SCREEN, 'utf8'), SCREEN);
  rmSync(CODE, { force: true });
  const show = left.url && existsSync(SHOW);
  if (!show) { systemctl('disable', '--now', SCREEN_UNIT); rmSync(unitFile(SCREEN_UNIT), { force: true }); }
  if (left.password) writeAtomic(SCREEN, `${JSON.stringify(left, null, 2)}\n`); else rmSync(SCREEN);       // the password of a Show is nowhere else
  if (show) writeAtomic(unitFile(SCREEN_UNIT), screenUnit('show'), 0o644);
  systemctl('daemon-reload'); if (show) systemctl('restart', SCREEN_UNIT);
  return true;
}

export function brokerUrl(text) {
  let u; try { u = new URL(text); } catch { throw new Error('--broker needs an address like mqtt://192.0.2.10:1883'); }
  if (!['mqtt:', 'mqtts:', 'ws:', 'wss:'].includes(u.protocol) || !u.hostname) throw new Error('--broker needs an address that starts with mqtt://, mqtts://, ws:// or wss://');
  if (u.username || u.password) throw new Error('--broker takes no login: leave out the part before the @. The login is in config.json already');
  return text;
}

// ---- Checks: { state: PASS, FAIL or WAIT, text, fix } ----
export const pass = text => ({ state: 'PASS', text }), fail = (text, fix) => ({ state: 'FAIL', text, fix }), wait = (text, fix) => ({ state: 'WAIT', text, fix });
export const checkNode = () => Number(process.versions.node.split('.')[0]) >= 22 ? pass(`node ${process.versions.node}`) : fail(`node is ${process.versions.node}, and Talk It Done needs 22 or later`, 'Get it from https://nodejs.org, or with nvm: nvm install 22');
const INSTALL = { 'c++': 'Two parts of Home Assistant are built on this PC. Debian and Ubuntu: sudo apt install build-essential (Fedora: sudo dnf install gcc-c++; Arch: sudo pacman -S base-devel)', uv: 'See https://docs.astral.sh/uv/getting-started/installation/', claude: 'See https://code.claude.com/docs/en/setup' };
export const checkTool = name => which(name) ? pass(name) : fail(`${name} is not installed`, INSTALL[name] || `Install ${name} with your package manager (Debian and Ubuntu: sudo apt install ${name})`);
// The guard rests on a field of the hook that an older Claude Code does not know
export function checkClaude() {
  if (!which('claude')) return checkTool('claude');
  const v = /\d+\.\d+\.\d+/.exec(spawnSync('claude', ['--version'], { encoding: 'utf8', timeout: 30_000 }).stdout || '')?.[0];
  if (!v) return fail('claude does not say its version', `Try claude --version in a terminal. Talk It Done needs ${CLAUDE_FROM} or later`);
  return tooOld(v) ? fail(`Claude Code is ${v}, and Talk It Done needs ${CLAUDE_FROM} or later: an older one lets a tool call through when the guard fails`, 'claude update, then restart your sessions') : pass(`Claude Code ${v}`);
}
export const checkSystemd = () => systemctl('show', '-p', 'Version').ok ? pass('systemd user services') : fail('the systemd user manager does not answer', WSL ? 'In WSL: put [boot] and systemd=true into /etc/wsl.conf, then run wsl --shutdown in Windows and open WSL again' : 'systemctl --user status says why');
// The sessions, and whether each can be spoken to. live: createSessions() of service/src/sessions.mjs
export function checkSessions(live) {
  const { fresh, sessions } = live.list();
  if (!fresh) return [fail('there is no list of Claude Code sessions: ~/.claude/sessions is missing', 'Start Claude Code once in a terminal: claude')];
  const deaf = sessions.filter(s => !live.entry(s)?.messagingSocketPath), mute = sessions.filter(s => !s.reg.status);
  return [
    mute.length ? fail(`${mute.length} of ${sessions.length} sessions do not say what they do`, 'Update Claude Code (claude update), then restart them') : pass(`Claude Code lists its sessions: ${sessions.length} running`),
    !sessions.length ? wait('the way into a session: no session is open now', 'Start claude in a terminal, and run this again') : deaf.length ? fail(`${deaf.length} of ${sessions.length} sessions take no messages`, 'Update Claude Code (claude update), then restart them') : pass('the sessions take messages'),
  ];
}
// Claude Code's own setting for messages from other sessions. It is the user's: this only says what it does
export function checkInbound(login) {
  let d; try { d = JSON.parse(readFileSync(settingsOf(login), 'utf8')); } catch { return null; }
  const v = d.crossSessionInbound, docs = 'https://code.claude.com/docs/en/settings-reference#crosssessioninbound';
  if (v === undefined) return d.permissions?.defaultMode === 'bypassPermissions' ? wait(`~/${login}: sessions that start in bypass mode ask at the PC before they take a spoken prompt`, `That is Claude Code's own rule. "crossSessionInbound": "accept" in ~/${login}/settings.json ends the question, for every program of yours that writes to a session: ${docs}`) : null;
  return v === 'accept' ? pass(`~/${login}: sessions take messages without asking`) : fail(`~/${login}/settings.json has crossSessionInbound "${v}", so ${v === 'hold' ? 'every spoken prompt waits at the PC' : 'no spoken prompt arrives'}`, docs);
}
// Puts it on the clipboard through stdin: an argument would show in the process list. null when it worked
export function toClipboard(value) {
  const tools = process.env.TALK_IT_DONE_CLIP ? [[process.env.TALK_IT_DONE_CLIP]] : [['clip.exe'], ['/mnt/c/Windows/System32/clip.exe'], ...process.env.WAYLAND_DISPLAY ? [['wl-copy']] : [], ['xclip', '-selection', 'clipboard'], ['xsel', '-ib']];
  const tool = tools.find(([t]) => t.includes('/') ? existsSync(t) : which(t));
  if (!tool) return 'no clipboard tool was found (clip.exe in WSL; wl-copy, xclip or xsel in Linux)';
  const r = spawnSync(tool[0], tool.slice(1), { input: value, stdio: ['pipe', 'ignore', 'ignore'], timeout: 10_000 });
  return r.status === 0 ? null : `${tool[0].split('/').at(-1)} ${r.error?.code || `ended with ${r.status}`}`;
}

// ---- settings.json: edited as text, so every byte that is not ours stays as it was ----
const GUARD = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'SubagentStart', 'Stop', 'StopFailure', 'SessionEnd'];
export const EVENTS = [...GUARD, 'PermissionRequest'];
// The guard runs before every tool call of every session, so a shell looks first whether this call's session has a voice
// record: that costs a millisecond or two, where starting node costs 50, and a broken node then stops no other session.
// For one that has a record, a guard that crashes, hangs or lost its node blocks the call (onFailure); without that, Claude
// Code would let it through. A state folder that cannot be read blocks too.
const guard = (hook, node) => `s="\${TALK_IT_DONE_STATE:-$HOME/.local/state/talk-it-done}"; [ -d "$s" ] || exit 0; [ -x "$s" ] || exit 2; [ -d "$s/voice" ] || exit 0; [ -r "$s/voice" ] && [ -x "$s/voice" ] || exit 2; i=; for f in "$s/voice/"*.json; do [ -e "$f" ] || continue; [ -n "$i" ] || i=$(cat); n="\${f##*/}"; case "$i" in *"\${n%.json}"*) printf '%s' "$i" | "${node}" "${hook}" PreToolUse; exit $?;; esac; done; exit 0`;
// The one beside an open question (question-hook.mjs). It never decides anything by failing, so no onFailure here: with "block" a broken one would close the question. The shell sees first
// whether anybody could answer, and exec leaves one process for the word that ends it. timeout: a day. After it the question stays, in the terminal only
const beside = (hook, node) => `[ -e "\${TALK_IT_DONE_STATE:-$HOME/.local/state/talk-it-done}/questions/on" ] && [ -f "${hook}" ] && [ -x "${node}" ] || exit 0; exec "${node}" "${hook}" 2>/dev/null`;
export const entry = (event, hook = HOOK, node = process.execPath) => event === 'PermissionRequest' ? { matcher: 'AskUserQuestion', hooks: [{ type: 'command', command: beside(hook.replace(/voice-hook\.mjs$/, 'question-hook.mjs'), node), timeout: 86_400 }] } : ({ hooks: [event === 'PreToolUse'
  ? { type: 'command', command: guard(hook, node), timeout: 30, onFailure: 'block' }
  : { type: 'command', command: `"${node}" "${hook}" ${event}`, timeout: 10 }] });
const OURS = /(?:voice|question)-hook\.mjs/, isOurs = h => OURS.test(h?.command || '');
const ours = d => Object.entries(d.hooks || {}).flatMap(([event, groups]) => groups.flatMap((group, i) => (group.hooks || []).flatMap((hook, n) => isOurs(hook) ? [{ event, group, hook, path: ['hooks', event, i, 'hooks', n] }] : [])));

const space = (t, i) => { while (/\s/.test(t[i] || '')) i++; return i; };
function skip(t, i) {                                   // the end of the value that starts at i
  if (t[i] === '"') { for (i++; t[i] !== '"'; i++) if (t[i] === '\\') i++; return i + 1; }
  if (!/[[{]/.test(t[i])) { while (/[^\s,\]}]/.test(t[i] || '')) i++; return i; }
  for (let depth = 0; ;) {
    if (t[i] === '"') { i = skip(t, i); continue; }
    if (/[[{]/.test(t[i])) depth++; else if (/[\]}]/.test(t[i]) && !--depth) return i + 1;
    i++;
  }
}
// The object or array at a path like ['hooks', 'Stop', 0]: its two brackets, and where each member starts and ends
function inside(t, path) {
  for (let i = space(t, 0), n = 0; ; n++) {
    const open = i, items = [];
    for (i = space(t, open + 1); !/[\]}]/.test(t[i]);) {
      const from = i; let key = items.length;
      if (t[open] === '{') { i = skip(t, from); key = JSON.parse(t.slice(from, i)); i = space(t, space(t, i) + 1); }
      const to = skip(t, i);
      items.push({ key, from, value: i, to });
      i = space(t, to); if (t[i] === ',') i = space(t, i + 1);
    }
    if (n === path.length) return { open, close: i, items };
    i = items.findLast(m => m.key === path[n]).value;
  }
}
function add(t, path, key, value) {                     // as the last member, in the indentation the file has
  const { open, close, items } = inside(t, path), unit = /\n([ \t]+)"/.exec(t)?.[1] || '  ', pad = `\n${unit.repeat(path.length + 1)}`;
  const text = (key === null ? '' : `${JSON.stringify(key)}: `) + JSON.stringify(value, null, unit).replace(/\n/g, pad), last = items.at(-1);
  return last ? `${t.slice(0, last.to)},${pad}${text}${t.slice(last.to)}` : `${t.slice(0, open + 1)}${pad}${text}\n${unit.repeat(path.length)}${t.slice(close)}`;
}
function cut(t, path) {
  const { open, close, items } = inside(t, path.slice(0, -1)), i = items.findLastIndex(m => m.key === path.at(-1));
  const [from, to] = i ? [items[i - 1].to, items[i].to] : items[1] ? [items[0].from, items[1].from] : [open + 1, close];
  return t.slice(0, from) + t.slice(to);
}

export const hasHook = text => ours(JSON.parse(text)).length > 0, mentions = text => OURS.test(text);
export function withoutHook(text) {
  for (;;) {
    const d = JSON.parse(text), [first] = ours(d);
    if (!first) return text;
    // Our hook, and with it the group, the event or "hooks" itself when nothing else is in there
    text = cut(text, first.path.slice(0, first.group.hooks.length > 1 ? 5 : d.hooks[first.event].length > 1 ? 3 : Object.keys(d.hooks).length > 1 ? 2 : 1));
  }
}
export function withHook(text) {
  const have = ours(JSON.parse(text));
  if (have.length === EVENTS.length && EVENTS.every(e => have.some(h => h.event === e && JSON.stringify(h.group) === JSON.stringify(entry(e))))) return text;
  text = withoutHook(text);
  for (const event of EVENTS) {
    const { hooks } = JSON.parse(text), group = entry(event);
    text = !hooks ? add(text, [], 'hooks', { [event]: [group] }) : !hooks[event] ? add(text, ['hooks'], event, [group]) : add(text, ['hooks', event], null, group);
  }
  return text;
}
// Everything in the file that is not ours, to compare two versions of it. A hook list with nothing in it counts as absent.
export function others(text) {
  const d = JSON.parse(text);
  for (const [event, groups] of Object.entries(d.hooks || {})) {
    const left = groups.map(g => ({ ...g, hooks: (g.hooks || []).filter(h => !isOurs(h)) })).filter(g => g.hooks.length);
    if (left.length) d.hooks[event] = left; else delete d.hooks[event];
  }
  if (d.hooks && !Object.keys(d.hooks).length) delete d.hooks;
  return JSON.stringify(d);
}
// Can a question be answered on the page? Without this hook it stays at the PC, and everything else works
export const answersQuestions = text => ours(JSON.parse(text)).some(h => h.event === 'PermissionRequest' && h.group.matcher === 'AskUserQuestion' && [...h.hook.command.matchAll(/"(\/[^"]+)"/g)].every(m => existsSync(m[1])));
export function hookProblem(text) {                     // null when the guard can run, 'none' when it is not in there
  const d = JSON.parse(text), have = ours(d).filter(h => h.event !== 'PermissionRequest');
  if (!have.length) return 'none';
  if (d.disableAllHooks) return 'has the hook, but disableAllHooks switches every hook off';
  const gone = have.flatMap(h => [...h.hook.command.matchAll(/"(\/[^"]+)"/g)].map(m => m[1])).find(p => !existsSync(p));
  if (gone) return `has a hook that needs ${tilde(gone)}, which is gone`;
  if (!GUARD.every(e => have.some(h => h.event === e && (!h.group.matcher || h.group.matcher === '*')))) return 'has only some of the hook entries';
  return have.every(h => h.event !== 'PreToolUse' || h.hook.onFailure === 'block') ? null : 'has a guard that would let calls through when it fails';
}

export const settingsOf = login => join(HOME, login, 'settings.json');
export const logins = () => readdirSync(HOME).filter(n => /^\.claude[\w.-]*$/.test(n) && existsSync(settingsOf(n))).sort();
export function readSettings(file) {
  const text = readFileSync(file, 'utf8'), d = parse(text, file), object = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const good = object(d) && (d.hooks === undefined || (object(d.hooks) && Object.values(d.hooks).every(l => Array.isArray(l) && l.every(g => object(g) && (g.hooks === undefined || Array.isArray(g.hooks))))));
  if (!good) throw new Error(`${tilde(file)} does not look like Claude Code settings`);
  return text;
}
export const backups = login => existsSync(BACKUP) ? readdirSync(BACKUP).filter(n => n.startsWith(`${login.slice(1)}.`)).sort().reverse().map(n => readFileSync(join(BACKUP, n), 'utf8')) : [];

// Changes one login's settings.json: change(text) gives the new text, or null to remove the file. Returns whether it changed.
// The old version is kept first. If another session writes in between, its version is read and changed instead.
export function editSettings(login, change, { dry = false } = {}) {
  let file = settingsOf(login);
  if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) file = realpathSync(file);       // the link stays a link
  const backup = join(BACKUP, `${login.slice(1)}.${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  for (let i = 0; i < 5; i++) {
    const was = existsSync(file) ? readSettings(file) : null, text = was ?? '{}\n', next = change(text);
    if (next === text) return false;
    if (others(next ?? '{}') !== others(text)) throw new Error(`${tilde(file)} has a layout this script cannot edit safely, so it was left alone`);
    if (dry) return true;
    if (was !== null) { mkdirSync(BACKUP, { recursive: true, mode: 0o700 }); writeFileSync(backup, was, { mode: 0o600 }); }
    const tmp = `${file}.${process.pid}.tmp`;
    if (next !== null) { const mode = was === null ? 0o600 : statSync(file).mode & 0o777; writeFileSync(tmp, next, { mode }); chmodSync(tmp, mode); }
    if ((existsSync(file) ? readFileSync(file, 'utf8') : null) !== was) { rmSync(tmp, { force: true }); continue; }
    if (next === null) rmSync(file); else renameSync(tmp, file);
    return true;
  }
  throw new Error(`${tilde(file)} kept changing while this ran: run it again`);
}
