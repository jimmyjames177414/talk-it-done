// install, uninstall and doctor, run for real from a copy of this repo, in a scratch home, with stand-ins for systemctl,
// npm and the Windows clipboard. Nothing here reads or writes the real home.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { connected, entry } from '../scripts/lib.mjs';
import { localDay } from '../service/src/videos.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-scripts-')), REPO = join(ROOT, 'the repo');      // the space is on purpose
after(() => rmSync(ROOT, { recursive: true, force: true }));
const SRC = resolve(import.meta.dirname, '..');
cpSync(SRC, REPO, { recursive: true, filter: p => !['.git', 'node_modules', 'ha', 'docs', 'reference', 'test'].includes(basename(p)) });

const SID = '11111111-0000-4000-8000-000000000000', EVENTS = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'SubagentStart', 'Stop', 'StopFailure', 'SessionEnd'];
const bash = command => ({ type: 'command', command, timeout: 5 });
// Like a real one: other hooks, some on the events Talk It Done uses, and keys in no special order
const SETTINGS = { env: { TOKEN: 'not-for-printing' }, permissions: { allow: ['Bash(git status)', 'Read'], deny: [] }, model: 'opus',
  hooks: { Stop: [{ hooks: [bash('say "done" \\ {[')] }], PreToolUse: [{ matcher: 'Bash', hooks: [bash('guard.sh')] }], Notification: [{ hooks: [bash('ping')] }] }, theme: 'dark', a10: 1, a9: 2 };
const pretty = (d, unit = 2, end = '\n') => JSON.stringify(d, null, unit) + end;
const SYSTEMCTL = `#!/bin/bash
echo "$*" >> "$HOME/systemctl.log"
[ -e "$HOME/no-systemd" ] && { echo "Failed to connect to bus" >&2; exit 1; }
case "$*" in
  *" enable "*) touch "$HOME/enabled" ;; *" disable "*) rm -f "$HOME/enabled" ;;
  *is-enabled*) [ -e "$HOME/enabled" ] && echo enabled || { echo disabled; exit 1; } ;;
  *" show talk-it-done"*) cat "$HOME/unit" 2>/dev/null || echo LoadState=not-found ;;
esac
exit 0
`;
const NPM = '#!/bin/bash\necho "$*" >> "$HOME/npm.log"\nmkdir -p node_modules && sleep 0.02 && echo {} > node_modules/.package-lock.json\n';

let homes = 0;
function box({ settings = pretty(SETTINGS), more = {}, repo = REPO } = {}) {
  const home = join(ROOT, `home${++homes}`), bin = join(home, 'bin'), claude = join(home, '.claude');
  for (const d of [bin, join(claude, 'sessions')]) mkdirSync(d, { recursive: true });
  for (const [n, text] of Object.entries({ systemctl: SYSTEMCTL, npm: NPM, clip: '#!/bin/bash\ncat > "$HOME/clipboard"\n', tmux: '#!/bin/bash\n', claude: '#!/bin/bash\necho "2.1.358 (Claude Code)"\n', python3: '#!/bin/bash\n' })) { writeFileSync(join(bin, n), text); chmodSync(join(bin, n), 0o755); }
  if (settings !== null) writeFileSync(join(claude, 'settings.json'), settings);
  const out = [];
  const env = { HOME: home, PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`, TALK_IT_DONE_CLIP: join(bin, 'clip'), ...more };
  const run = (script, ...args) => new Promise(done => execFile(join(repo, 'scripts', script), args, { env }, (err, stdout, stderr) => { const text = stdout + stderr; out.push(text); done({ code: err ? err.code : 0, text }); }));
  const at = (...p) => join(home, ...p), read = (...p) => readFileSync(at(...p), 'utf8');
  // a session as Claude Code registers it. The number must be that of a program that runs
  const session = (pid, id, name, root = '.claude', more = {}) => { mkdirSync(join(home, root, 'sessions'), { recursive: true }); writeFileSync(join(home, root, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: id, name, cwd: '/', kind: 'interactive', status: 'idle', messagingSocketPath: '/nowhere/x.sock', ...more })); };
  return { home, env, session, run, at, read, out, file: at('.claude/settings.json'), config: () => JSON.parse(read('.config/talk-it-done/config.json')), said: () => out.join('\n'),
    calls: () => existsSync(at('systemctl.log')) ? read('systemctl.log').split('\n').filter(l => /--user (?!show|is-)/.test(l)).map(l => l.replace('--user ', '')) : [] };
}
// Every file under a home with its mode and content; the stand-ins' own files are not the scripts' work
function snapshot(home, dir = home) {
  return Object.assign({}, ...readdirSync(dir, { withFileTypes: true }).filter(e => !/\.log$|^(enabled|clipboard|unit|bin)$/.test(e.name)).map(e => {
    const p = join(dir, e.name), key = p.slice(home.length);
    if (e.isSymbolicLink()) return { [key]: 'link' };
    const mode = (statSync(p).mode & 0o777).toString(8);
    return e.isDirectory() ? { [key]: mode, ...snapshot(home, p) } : { [key]: `${mode} ${readFileSync(p, 'utf8')}` };
  }));
}
const mode = p => (statSync(p).mode & 0o777).toString(8);
const mine = text => Object.entries(JSON.parse(text).hooks || {}).flatMap(([event, groups]) => groups.filter(g => g.hooks.some(h => /voice-hook/.test(h.command))).map(g => ({ event, ...g })));

test('the hook for questions goes in once, for that tool only, comes out again, and doctor says when it is missing', async () => {
  const b = box({ settings: pretty({ ...SETTINGS, hooks: { ...SETTINGS.hooks, PermissionRequest: [{ matcher: 'AskUserQuestion', hooks: [bash('own.sh')] }] } }) }), was = readFileSync(b.file, 'utf8'), all = () => JSON.parse(readFileSync(b.file, 'utf8')).hooks.PermissionRequest, says = async () => (await b.run('doctor')).text; for (let i = 0; i < 2; i++) await b.run('install');
  assert.deepEqual(all(), [{ matcher: 'AskUserQuestion', hooks: [bash('own.sh')] }, entry('PermissionRequest', `${REPO}/hooks/voice-hook.mjs`)]); assert.ok(all()[1].hooks[0].command.includes(`"${REPO}/hooks/question-hook.mjs"`)); assert.match(await says(), /^PASS {2}~\/\.claude has the hook, and the one for questions$/m);
  const text = readFileSync(b.file, 'utf8'), d = JSON.parse(text); d.hooks.PermissionRequest.pop(); writeFileSync(b.file, pretty(d)); assert.match(await says(), /^WAIT {2}~\/\.claude has the hook, and not the one for questions/m); writeFileSync(b.file, text.replace('hooks/question-hook.mjs', 'gone/question-hook.mjs')); assert.match(await says(), /^WAIT {2}.*not the one for questions/m);
  await b.run('install'); assert.equal(all().length, 2, 'an old one is replaced'); await b.run('uninstall'); assert.equal(readFileSync(b.file, 'utf8'), was);
});
test('install sets everything up, closed to other users', async () => {
  const b = box(), r = await b.run('install');
  assert.equal(r.code, 0, r.text);
  assert.deepEqual([mode(b.at('.config/talk-it-done')), mode(b.at('.config/talk-it-done/config.json')), mode(b.at('.local/state/talk-it-done')), mode(b.at('.local/state/talk-it-done/backup'))], ['700', '600', '700', '700']);
  const c = b.config();
  assert.match(c.secret, /^[0-9a-f]{64}$/); assert.ok(c.mqtt.password.length >= 24);
  assert.deepEqual({ ...c, secret: 0, mqtt: { ...c.mqtt, password: 0 } }, { mqtt: { url: null, username: 'talkitdone', password: 0 }, secret: 0, wakeWord: 'computer', hours: { from: '07:00', to: '23:00' }, wakeWords: ['computer', 'alexa', 'echo', 'amazon', 'ziggy'], aliases: {} });
  assert.deepEqual(mine(readFileSync(b.file, 'utf8')).map(g => [g.event, g.matcher, g.hooks]).sort(), EVENTS.map(e => [e, undefined, entry(e, `${REPO}/hooks/voice-hook.mjs`).hooks]).sort());
  const guard = entry('PreToolUse', `${REPO}/hooks/voice-hook.mjs`).hooks[0]; assert.equal(guard.onFailure, 'block'); assert.equal(guard.timeout, 30); assert.ok(guard.command.includes(`"${process.execPath}" "${REPO}/hooks/voice-hook.mjs" PreToolUse`));
  const unit = b.read('.config/systemd/user/talk-it-done.service');
  for (const l of [`ExecStart="${process.execPath}" "${REPO}/service/src/main.mjs"`, 'After=network-online.target', 'Restart=always', 'RestartSec=5', 'RestartPreventExitStatus=78', 'WantedBy=default.target']) assert.ok(unit.split('\n').includes(l), l);
  assert.ok(unit.includes(`\nEnvironment="PATH=${b.home}/.local/bin:${b.home}/bin:${dirname(process.execPath)}:/usr/bin:/bin:/usr/local/bin"\n`), unit);
  assert.deepEqual(b.calls(), ['daemon-reload', 'enable talk-it-done.service']);                       // no broker yet, so not started
  assert.match(r.text, /not started yet[\s\S]*--broker mqtt:/); assert.doesNotMatch(r.text, /Not ready/);
});
test('with a broker it starts, and running it twice equals once', async () => {
  const b = box(), one = await b.run('install', '--broker', 'mqtt://192.0.2.10:1883'), was = snapshot(b.home);
  assert.equal(b.config().mqtt.url, 'mqtt://192.0.2.10:1883'); assert.equal(b.calls().at(-1), 'restart talk-it-done.service');
  const two = await b.run('install');
  assert.deepEqual([one.code, two.code], [0, 0]); assert.deepEqual(snapshot(b.home), was);
  assert.equal(two.text.match(/^Done: /gm).length, 1);                                              // only the restart
});
test('the service finds the same tmux as your shell when there are two', async () => {
  const b = box(), first = b.at('first'); mkdirSync(first); cpSync(b.at('bin/tmux'), join(first, 'tmux')); b.env.PATH = `/nowhere:${first}:${b.env.PATH}`;
  await b.run('install'); assert.match(b.read('.config/systemd/user/talk-it-done.service'), new RegExp(`PATH=${b.home}/.local/bin:${first}:${b.home}/bin:`));
});
test('a dry run changes nothing', async () => {
  const b = box(), was = snapshot(b.home), r = await b.run('install', '--dry-run', '--broker', 'mqtt://192.0.2.10');
  assert.equal(r.code, 0); assert.deepEqual(snapshot(b.home), was); assert.deepEqual(b.calls(), []);
  assert.match(r.text, /Would create .*config\.json/); assert.match(r.text, /Would put the hook in ~\/\.claude\/settings\.json/); assert.doesNotMatch(r.text, /^Done/m);
});
test('npm ci runs when node_modules is missing or older than the lock file, and only then', async () => {
  const built = join(REPO, 'service/node_modules'), b = box(), count = () => existsSync(b.at('npm.log')) ? b.read('npm.log').trim().split('\n') : [];
  rmSync(built, { recursive: true, force: true });
  await b.run('install'); assert.deepEqual(count(), ['ci --omit=dev']); await b.run('install'); assert.equal(count().length, 1);
  await new Promise(r => setTimeout(r, 30)); writeFileSync(join(REPO, 'service/package-lock.json'), readFileSync(join(REPO, 'service/package-lock.json')));
  await b.run('install'); assert.equal(count().length, 2);
});
test('a secret, a password and anything else in the config are kept', async () => {
  const b = box(); await b.run('install'); const c = b.config();
  writeFileSync(b.at('.config/talk-it-done/config.json'), JSON.stringify({ ...c, aliases: { website: 'menu' }, extra: 1 })); chmodSync(b.at('.config/talk-it-done/config.json'), 0o644); chmodSync(b.at('.config/talk-it-done'), 0o755);
  await b.run('install', '--broker', 'wss://broker.example:8884/mqtt');
  assert.deepEqual(b.config(), { ...c, mqtt: { ...c.mqtt, url: 'wss://broker.example:8884/mqtt' }, aliases: { website: 'menu' }, extra: 1 });
  assert.deepEqual([mode(b.at('.config/talk-it-done')), mode(b.at('.config/talk-it-done/config.json'))], ['700', '600']);
});
test('bad broker addresses are refused before anything changes, and a login in one is not repeated', async () => {
  for (const url of ['http://a:1', 'mqtt://', 'nonsense', 'mqtt://talkitdone:hunter2@a:1883']) { const b = box(), was = snapshot(b.home), r = await b.run('install', '--broker', url); assert.equal(r.code, 1, url); assert.deepEqual(snapshot(b.home), was); assert.doesNotMatch(r.text, /hunter2/); }
});

// ---- settings.json ----
const compact = '{"model":"opus","hooks":{"Stop":[{"hooks":[{"type":"command","command":"x"}]}]}}';
const LAYOUTS = { 'two spaces': pretty(SETTINGS), 'no newline at the end': pretty(SETTINGS, 2, ''), 'four spaces': pretty(SETTINGS, 4), tabs: pretty(SETTINGS, '\t'), 'one line': compact, 'no hooks': pretty({ model: 'opus', env: {} }), empty: '{}', 'an empty hooks': '{\n  "hooks": {},\n  "b": [ ]\n}\n', 'an empty event': '{ "hooks": { "Stop": [] } }',
  'laid out by hand': '\n{ "a" : [1,2,  3.0], "\\u0041": 1e3,\n\n  "hooks" : { "Stop":[ {"hooks":[{"type":"command","command":"a \\"b\\" ]}, {"}]} ] ,\n "Notification" : [] },"z":null }  ' };
for (const [name, text] of Object.entries(LAYOUTS)) test(`settings.json, ${name}: every other byte stays, and uninstall gives the file back`, async () => {
  const b = box({ settings: text }); chmodSync(b.file, 0o640);
  assert.equal((await b.run('install')).code, 0);
  const now = readFileSync(b.file, 'utf8'); assert.equal(mine(now).length, 7); assert.equal(mode(b.file), '640');
  let i = 0; for (const ch of now) if (ch === text[i]) i++;                                         // the old text is still there, in order
  if (!/empty/.test(name)) assert.equal(i, text.length);
  const backup = readdirSync(b.at('.local/state/talk-it-done/backup')); assert.equal(backup.length, 1);
  assert.equal(b.read('.local/state/talk-it-done/backup', backup[0]), text); assert.equal(mode(b.at('.local/state/talk-it-done/backup', backup[0])), '600');
  assert.equal((await b.run('uninstall')).code, 0); assert.equal(readFileSync(b.file, 'utf8'), text); assert.equal(mode(b.file), '640');
});
test('the usual layout comes out exactly as Claude Code would write it', async () => { const b = box(); await b.run('install'); const now = readFileSync(b.file, 'utf8'), d = JSON.parse(now); assert.equal(now, pretty(d)); assert.deepEqual(Object.keys(d), Object.keys(SETTINGS)); assert.deepEqual(d.hooks.Stop[0], SETTINGS.hooks.Stop[0]); });
test('uninstall keeps what others changed since', async () => {
  const b = box(); await b.run('install'); const d = JSON.parse(readFileSync(b.file, 'utf8')); d.theme = 'light'; d.hooks.Stop.push({ hooks: [bash('later')] }); writeFileSync(b.file, pretty(d));
  await b.run('uninstall'); const want = structuredClone(SETTINGS); want.theme = 'light'; want.hooks.Stop.push({ hooks: [bash('later')] }); assert.equal(readFileSync(b.file, 'utf8'), pretty(want));
});
test('our old entries are replaced, not doubled, and a hook beside one survives', async () => {
  const s = structuredClone(SETTINGS), old = e => bash(`"/gone/node" "/old/hooks/voice-hook.mjs" ${e}`);
  s.hooks.Stop[0].hooks.unshift(old('Stop')); s.hooks.PreToolUse.unshift({ matcher: 'Bash', hooks: [old('PreToolUse')] }); s.hooks.SubagentStop = [{ hooks: [old('SubagentStop')] }];
  const b = box({ settings: pretty(s) }); await b.run('install'); const now = readFileSync(b.file, 'utf8');
  assert.deepEqual(mine(now).map(g => g.event).sort(), [...EVENTS].sort()); assert.doesNotMatch(now, /old|gone/); assert.deepEqual(JSON.parse(now).hooks.Stop[0], SETTINGS.hooks.Stop[0]);
});
test('broken or strange settings stop the install before it changes anything', async () => {
  for (const text of ['{ "env": { "TOKEN": not-for-printing } }', '[]', '{"hooks":[]}', '{"hooks":{"Stop":{}}}', '']) { const b = box({ settings: text }), was = snapshot(b.home), r = await b.run('install'); assert.equal(r.code, 1, text); assert.deepEqual(snapshot(b.home), was); assert.match(r.text, /~\/\.claude\/settings\.json/); assert.doesNotMatch(r.text, /not-for-pr/); }
});
test('a symlinked settings.json stays a link and its target changes', async () => {
  const b = box({ settings: null }), real = b.at('dotfiles.json'); writeFileSync(real, pretty(SETTINGS)); symlinkSync(real, b.file);
  await b.run('install'); assert.ok(lstatSync(b.file).isSymbolicLink()); assert.equal(mine(readFileSync(real, 'utf8')).length, 7);
  await b.run('uninstall'); assert.ok(lstatSync(b.file).isSymbolicLink()); assert.equal(readFileSync(real, 'utf8'), pretty(SETTINGS));
});
test('no settings.json: one is made, and removed again', async () => { const b = box({ settings: null }); await b.run('install'); assert.equal(mine(readFileSync(b.file, 'utf8')).length, 7); assert.equal(mode(b.file), '600'); await b.run('uninstall'); assert.ok(!existsSync(b.file)); });
test('other logins: only when named, brought up to date later, all cleaned by uninstall', async () => {
  const b = box(), of = l => b.at(`.claude-${l}/settings.json`); for (const l of ['second', 'pro']) { mkdirSync(b.at(`.claude-${l}`)); writeFileSync(of(l), pretty({ l })); }
  assert.equal((await b.run('install', '--login', 'nobody')).code, 1); assert.equal((await b.run('install', '--login', '../x')).code, 1); assert.equal(readFileSync(b.file, 'utf8'), pretty(SETTINGS));
  await b.run('install', '--login', 'second'); assert.equal(mine(readFileSync(of('second'), 'utf8')).length, 7); assert.equal(readFileSync(of('pro'), 'utf8'), pretty({ l: 'pro' }));
  writeFileSync(of('second'), readFileSync(of('second'), 'utf8').replaceAll(process.execPath, '/gone/node')); await b.run('install'); assert.doesNotMatch(readFileSync(of('second'), 'utf8'), /gone/);
  await b.run('uninstall'); assert.equal(readFileSync(of('second'), 'utf8'), pretty({ l: 'second' }));
});
test('another session writing at the same moment does not lose its change', () => {
  const b = box(), code = `import { editSettings, settingsOf, withHook } from ${JSON.stringify(join(REPO, 'scripts/lib.mjs'))}; import { readFileSync, writeFileSync } from 'node:fs';
    let n = 0; const f = settingsOf('.claude'); editSettings('.claude', t => { const next = withHook(t); if (!n++) writeFileSync(f, readFileSync(f, 'utf8').replace('dark', 'light')); return next; }); console.log(n);`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { env: b.env, encoding: 'utf8' }); assert.equal(r.stdout.trim(), '2', r.stderr);
  const d = JSON.parse(readFileSync(b.file, 'utf8')); assert.equal(d.theme, 'light'); assert.equal(mine(readFileSync(b.file, 'utf8')).length, 7); assert.deepEqual(readdirSync(b.at('.claude')), ['sessions', 'settings.json']);
});
test('the installed command line works: it refuses an edit on a voice turn', async () => {
  const repo = join(ROOT, 'repo'); cpSync(REPO, repo, { recursive: true });                          // voice-hook.mjs does nothing under a path with a space
  const b = box({ repo }); await b.run('install'); mkdirSync(b.at('.local/state/talk-it-done/voice')); writeFileSync(b.at(`.local/state/talk-it-done/voice/${SID}.json`), JSON.stringify({ id: 'a1b2c3d4e5f60718', mode: 'conversation' }));
  const { command } = JSON.parse(readFileSync(b.file, 'utf8')).hooks.PreToolUse.at(-1).hooks[0];
  const r = spawnSync('/bin/sh', ['-c', command], { env: b.env, encoding: 'utf8', input: JSON.stringify({ session_id: SID, hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/x' }, transcript_path: '/nope' }) });
  assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny', r.stderr);
});

// ---- uninstall ----
test('uninstall removes the service and the state, keeps the config, and can run twice', async () => {
  const b = box(); await b.run('install', '--broker', 'mqtt://192.0.2.10'); mkdirSync(b.at('.local/state/talk-it-done/voice')); writeFileSync(b.at('.local/state/talk-it-done/status.json'), '{}');
  const r = await b.run('uninstall'); assert.equal(r.code, 0, r.text);
  assert.ok(b.calls().includes('disable --now talk-it-done.service')); assert.ok(!existsSync(b.at('.config/systemd/user/talk-it-done.service'))); assert.deepEqual(readdirSync(b.at('.local/state/talk-it-done')), ['backup']);
  assert.match(b.config().secret, /^[0-9a-f]{64}$/); for (const w of ['integration', 'custom_components/talk_it_done', 'broker login talkitdone', 'dashboard', 'Assist pipeline']) assert.ok(r.text.includes(w), w);
  const was = snapshot(b.home), two = await b.run('uninstall'); assert.equal(two.code, 0); assert.match(two.text, /nothing left to remove/); assert.deepEqual(snapshot(b.home), was);
  await b.run('uninstall', '--purge'); assert.ok(!existsSync(b.at('.config/talk-it-done')));
});
test('uninstall goes on past a settings file it cannot read, and says so', async () => {
  const b = box(); mkdirSync(b.at('.claude-second')); writeFileSync(b.at('.claude-second/settings.json'), '{}'); await b.run('install', '--login', 'second'); const broken = `${readFileSync(b.file, 'utf8')}}`; writeFileSync(b.file, broken);
  const r = await b.run('uninstall'); assert.equal(r.code, 1); assert.match(r.text, /Problem: ~\/\.claude\/settings\.json is not valid JSON/); assert.equal(readFileSync(b.file, 'utf8'), broken); assert.equal(b.read('.claude-second/settings.json'), '{}');
});
test('without systemd user services nothing is installed', async () => { const b = box(); writeFileSync(b.at('no-systemd'), ''); const was = snapshot(b.home), r = await b.run('install'); assert.equal(r.code, 1); assert.match(r.text, /systemd user manager does not answer/); assert.deepEqual(snapshot(b.home), was); });

// ---- doctor ----
const state = (r, re) => r.text.split('\n').find(l => re.test(l))?.slice(0, 4);
const now = () => Number(process.hrtime.bigint() / 1000n);
const unit = (more = {}) => Object.entries({ LoadState: 'loaded', ActiveState: 'active', SubState: 'running', NRestarts: 0, ExecMainStatus: 0, ActiveEnterTimestampMonotonic: now() - 3600e6, ...more }).map(([k, v]) => `${k}=${v}`).join('\n');
async function healthy() {
  const broker = net.createServer(s => s.end()); await new Promise(r => broker.listen(0, '127.0.0.1', r).unref());       // a failing test must not hang on it
  const b = box(), S = b.at('.local/state/talk-it-done');
  await b.run('install', '--broker', `mqtt://127.0.0.1:${broker.address().port}`);
  for (const d of ['voice', 'seen', 'released', 'checkin', 'follow', 'agents', 'events']) mkdirSync(join(S, d));
  const status = (more = {}) => writeFileSync(join(S, 'status.json'), JSON.stringify({ at: Date.now(), pid: 1, broker: true, homeAssistant: true, voice: false, mode: 'conversation', ...more }));
  status(); writeFileSync(b.at('unit'), unit());
  return { ...b, S, status, unit: more => writeFileSync(b.at('unit'), unit(more)), close() { broker.close(); } };
}
test('doctor on a healthy install: all PASS, exit 0, and it writes nothing', async () => {
  const b = await healthy(), id2 = SID.replace(/^1+/, '22222222'); mkdirSync(b.at('.claude-second')); writeFileSync(b.at('.claude-second/settings.json'), '{}');
  b.session(process.pid, SID, 'website'); b.session(process.ppid, id2, 'menu'); b.session(1, id2.replace(/^2+/, '33333333'), 'letters', '.claude-second');
  writeFileSync(join(b.S, 'checkin', `${SID}.json`), JSON.stringify({ v: 1, pid: process.pid }));
  const was = snapshot(b.home), r = await b.run('doctor'); b.close();
  assert.equal(r.code, 0, r.text); assert.doesNotMatch(r.text, /^FAIL/m); assert.deepEqual(snapshot(b.home), was); assert.equal(state(r, /claude-second has no hook/), 'WAIT');
  assert.match(r.text, /^ {2}website +voice, its guard is checked in$/m); assert.match(r.text, /^ {2}menu +status only until you type in it, or restart it$/m); assert.match(r.text, /^ {2}letters +status only: ~\/\.claude-second has no working hook$/m);
  assert.match(r.text, /Home Assistant is connected: voice is off, conversation mode/);
});
test('doctor names each fault, with a fix under it', async () => {
  const b = await healthy(), see = async (re, want) => { const r = await b.run('doctor'); assert.equal(state(r, re), want, r.text); assert.equal(r.code, want === 'FAIL' ? 1 : 0); if (want === 'FAIL') assert.match(r.text.split('\n')[r.text.split('\n').findIndex(l => re.test(l)) + 1], /^ {6}\S/); };
  const cfg = b.at('.config/talk-it-done/config.json'), good = readFileSync(cfg, 'utf8'), settings = readFileSync(b.file, 'utf8');
  b.unit({ NRestarts: 9, ActiveEnterTimestampMonotonic: now() - 2e6 }); await see(/keeps restarting, 9 times/, 'FAIL'); b.unit({ NRestarts: 9 }); await see(/running, after 9 restarts/, 'PASS');
  b.unit({ ActiveState: 'failed', SubState: 'failed', ExecMainStatus: 78 }); await see(/refused its config/, 'FAIL'); b.unit({ ActiveState: 'inactive', SubState: 'dead' }); await see(/the service is inactive/, 'FAIL'); b.unit();
  b.status({ at: Date.now() - 90_000 }); await see(/last reported 9\d seconds ago/, 'FAIL'); b.status({ broker: false }); await see(/not logged in to the broker/, 'FAIL');
  b.status({ homeAssistant: false }); await see(/no word from Home Assistant yet/, 'WAIT'); writeFileSync(join(b.S, 'state.json'), JSON.stringify({ lastControl: Date.now() - 1e6 })); await see(/no word from Home Assistant since/, 'FAIL'); b.status();
  chmodSync(cfg, 0o644); await see(/other users can read/, 'FAIL'); chmodSync(cfg, 0o600);
  writeFileSync(cfg, good.replace(/"secret": "\w/, '"secret": "')); await see(/lacks a good secret/, 'FAIL'); writeFileSync(cfg, good.replace(/"password": "/, '"password": x"')); await see(/config\.json is not valid JSON/, 'FAIL'); writeFileSync(cfg, good.replace(/:\d+",/, ':1",')); await see(/nothing answers at 127\.0\.0\.1 port 1 /, 'FAIL'); writeFileSync(cfg, good);
  b.session(process.pid, SID, 'website', '.claude', { messagingSocketPath: undefined }); await see(/1 of 1 sessions take no messages/, 'FAIL'); b.session(process.pid, SID, 'website', '.claude', { status: undefined }); await see(/1 of 1 sessions do not say what they do/, 'FAIL'); b.session(process.pid, SID, 'website'); await see(/the sessions take messages/, 'PASS');
  writeFileSync(b.file, settings.replace('{', '{ "crossSessionInbound": "refuse",')); await see(/no spoken prompt arrives/, 'FAIL'); writeFileSync(b.file, settings.replace('{', '{ "crossSessionInbound": "accept",')); await see(/take messages without asking/, 'PASS'); writeFileSync(b.file, settings);
  writeFileSync(b.file, settings.replaceAll(process.execPath, '/gone/node')); await see(/needs \/gone\/node, which is gone/, 'FAIL'); writeFileSync(b.file, settings.replace('"StopFailure"', '"Other"')); await see(/only some of the hook entries/, 'FAIL');
  writeFileSync(b.file, settings.replace('{', '{ "disableAllHooks": true,')); await see(/disableAllHooks switches every hook off/, 'FAIL'); writeFileSync(b.file, pretty(SETTINGS)); await see(/~\/\.claude has no hook/, 'FAIL'); writeFileSync(b.file, settings);
  rmSync(b.at('.claude/sessions'), { recursive: true }); await see(/there is no list of Claude Code sessions/, 'FAIL'); b.close();
  const { secret, mqtt } = JSON.parse(good); assert.ok(![secret, secret.slice(1, 12), mqtt.password, mqtt.password.slice(0, 8)].some(s => b.said().includes(s)));
});
test('doctor before the install, and before the broker is known', async () => {
  const b = box(), was = snapshot(b.home), r = await b.run('doctor'); assert.equal(r.code, 1); assert.equal(state(r, /config\.json is missing/), 'FAIL'); assert.deepEqual(snapshot(b.home), was);
  await b.run('install'); writeFileSync(b.at('unit'), unit({ ActiveState: 'inactive', SubState: 'dead' })); const two = await b.run('doctor');
  assert.equal(state(two, /no broker address yet/), 'WAIT'); assert.equal(state(two, /service is not started/), 'WAIT'); assert.ok(!existsSync(b.at('.local/state/talk-it-done/voice')));
});
test('the clipboard gets exactly the secret or the password, and no output ever shows them', async () => {
  const b = box(); assert.equal((await b.run('doctor', '--copy-secret')).code, 1); await b.run('install'); const { secret, mqtt } = b.config();
  assert.equal((await b.run('doctor', '--copy-secret')).text, 'The secret is on the clipboard.\n'); assert.equal(b.read('clipboard'), secret);
  assert.equal((await b.run('doctor', '--copy-password')).code, 0); assert.equal(b.read('clipboard'), mqtt.password); assert.equal((await b.run('doctor', '--copy-secret', '--copy-password')).code, 1);
  await b.run('install', '--dry-run'); await b.run('install', '--broker', 'mqtt://192.0.2.10'); await b.run('doctor'); await b.run('uninstall', '--purge');
  for (const s of [secret, mqtt.password, 'not-for-printing']) assert.ok(!b.said().includes(s));
});
test('uninstall stops while a running session is still guarded, unless forced', () => {
  const home = join(ROOT, 'voice-home'), state = join(home, '.local/state/talk-it-done'), id = '22222222-0000-4000-8000-000000000000';
  for (const d of ['voice', 'checkin', 'released']) mkdirSync(join(state, d), { recursive: true });
  writeFileSync(join(state, 'voice', `${id}.json`), '{"id":"a"}'); writeFileSync(join(state, 'checkin', `${id}.json`), JSON.stringify({ pid: process.pid }));
  const go = (...a) => spawnSync(process.execPath, [join(REPO, 'scripts/uninstall.mjs'), ...a], { env: { HOME: home, PATH: '/usr/bin:/bin' }, encoding: 'utf8' });
  const first = go(); assert.equal(first.status, 1); assert.match(first.stderr, /still guarded after a spoken prompt \(22222222\)/); assert.ok(existsSync(join(state, 'voice', `${id}.json`)));
  writeFileSync(join(state, 'released', `${id}.json`), '{"id":"a"}'); assert.equal(go().status, 0); assert.ok(!existsSync(join(state, 'voice')));
  mkdirSync(join(state, 'voice')); mkdirSync(join(state, 'checkin')); writeFileSync(join(state, 'voice', `${id}.json`), '{"id":"b"}'); writeFileSync(join(state, 'checkin', `${id}.json`), JSON.stringify({ pid: process.pid })); assert.equal(go('--force').status, 0);
});

// ---- which Claude Code, and what purge leaves ----
const older = (b, says) => { writeFileSync(join(b.home, 'bin/claude'), `#!/bin/bash\n${says}\n`); chmodSync(join(b.home, 'bin/claude'), 0o755); };
test('a Claude Code whose guard could fail open is refused, by install and by doctor, and a session that still runs one is status only', async () => {
  const b = await healthy(), was = snapshot(b.home); b.session(process.pid, SID, 'website', '.claude', { version: '2.1.294' }); writeFileSync(join(b.S, 'checkin', `${SID}.json`), JSON.stringify({ v: 1, pid: process.pid }));
  let r = await b.run('doctor'); assert.match(r.text, /website +status only: it runs an older Claude Code \(2\.1\.294\)/); b.session(process.pid, SID, 'website', '.claude', { version: '2.1.295' }); r = await b.run('doctor'); assert.match(r.text, /website +voice/); assert.equal(state(r, /Claude Code 2\.1\.358/), 'PASS');
  for (const says of ['echo "2.1.294 (Claude Code)"', 'echo "1.9.999"', 'exit 1']) { older(b, says); assert.equal(state(await b.run('doctor'), /needs 2\.1\.295|does not say its version/), 'FAIL', says);
    const c = box(); older(c, says); const empty = snapshot(c.home), i = await c.run('install'); assert.equal(i.code, 1); assert.match(i.text, /nothing was changed: with this Claude Code/); assert.deepEqual(snapshot(c.home), empty); }
  assert.ok(was); b.close();
});
test('doctor with no session open says so, and that is no fault', async () => { const b = await healthy(), r = await b.run('doctor'); b.close(); assert.equal(r.code, 0, r.text); assert.equal(state(r, /no session is open now/), 'WAIT'); assert.match(r.text, /None is open\. Start claude/); assert.doesNotMatch(r.text, /MISSING/); });
test('purge says what it leaves, and home-assistant explains one whose login went with it; without a compiler it changes nothing', async () => {
  const b = box(), root = b.at('.local/share/talk-it-done'); await b.run('install'); mkdirSync(join(root, 'home-assistant/.storage'), { recursive: true }); writeFileSync(join(root, 'home-assistant/.storage/onboarding'), '{"data":{"done":["user"]}}');
  mkdirSync(b.at('.config/systemd/user'), { recursive: true }); const u = b.at('.config/systemd/user/talk-it-done-home-assistant.service'); writeFileSync(u, ''); assert.match((await b.run('uninstall', '--purge')).text, /nothing was removed: run scripts\/home-assistant --remove/); rmSync(u);
  const r = await b.run('uninstall', '--purge'); assert.equal(r.code, 0, r.text); assert.match(r.text, /Kept: ~\/\.local\/share\/talk-it-done.*no longer has its login.*rm -r ~\/\.local\/share\/talk-it-done/); assert.doesNotMatch(r.text, /by hand/);
  await b.run('install'); writeFileSync(b.at('bin/uv'), '#!/bin/bash\necho "$*" >> "$HOME/uv.log"\nexit 1\n'); chmodSync(b.at('bin/uv'), 0o755); const was = snapshot(b.home), h = await b.run('home-assistant'); assert.equal(h.code, 1); assert.match(h.text, /from an earlier install.*login is gone/); assert.match(h.text, /mv ~/); assert.deepEqual(snapshot(b.home), was);
  rmSync(root, { recursive: true }); const none = spawnSync(process.execPath, [join(REPO, 'scripts/home-assistant.mjs')], { env: { ...b.env, PATH: b.at('bin') }, encoding: 'utf8' }); assert.equal(none.status, 1); assert.match(none.stderr, /c\+\+ is not installed.*build-essential/); assert.ok(!existsSync(root)); assert.ok(!existsSync(b.at('uv.log')));
});
test('--help on every script: it says how, and does nothing', async () => {
  const b = box(), was = snapshot(b.home); for (const f of readdirSync(join(REPO, 'scripts')).filter(f => !f.includes('.'))) for (const h of ['--help', '-h']) { const r = await b.run(f, h); assert.equal(r.code, 0, f); assert.ok(r.text.includes(`scripts/${f}`) && !/^\/\/|import /m.test(r.text), f); } assert.deepEqual(snapshot(b.home), was);
});
test('show and speech can be taken out when Home Assistant is gone', async () => {
  const b = box({ more: { TALK_IT_DONE_HA: 'http://127.0.0.1:9' } }); await b.run('install'); const units = ['hears', 'speaks', 'screen'].map(n => b.at(`.config/systemd/user/talk-it-done-${n}.service`)); for (const u of units) writeFileSync(u, ''); writeFileSync(b.at('.config/talk-it-done/show.json'), '{"address":"10.0.0.20"}'); writeFileSync(b.at('.config/talk-it-done/home-assistant.json'), '{"username":"home","password":"x"}');
  for (const s of ['show', 'speech']) { const r = await b.run(s, '--remove'); assert.equal(r.code, 0, r.text); assert.match(r.text, /Home Assistant was not reached/); } for (const u of [...units, b.at('.config/talk-it-done/show.json')]) assert.ok(!existsSync(u), u);
});

// ---- the parts for an Echo without Alexa ----
test('a connection this PC holds to the Show counts, one that is only being tried does not', () => {
  const b = box(), table = b.at('tcp'), row = (n, remote, state) => `   ${n}: 200200C0:B305 ${remote} ${state} 00000000:00000000 00:00000000 00000000  1000        0 1 1\n`;
  writeFileSync(table, `  sl  local_address rem_address   st\n${row(0, '1C0200C0:413C', '01')}${row(1, '1D0200C0:413C', '02')}`);
  assert.equal(connected('192.0.2.28', 16700, table), true); assert.equal(connected('192.0.2.29', 16700, table), false); assert.equal(connected('192.0.2.28', 2324, table), false); assert.equal(connected('192.0.2.28', 16700, b.at('none')), false);
});
test('show: only an address at home, and only after the speech programs', async () => {
  const b = box();
  for (const a of [[], ['--address', '8.8.8.8'], ['--address', 'evil.example'], ['--address', '10.0.0.20.example.com'], ['--address', '172.32.0.1']]) { const r = await b.run('show', ...a); assert.equal(r.code, 1); assert.match(r.text, /address in your home network/); }
  const r = await b.run('show', '--address', '10.0.0.20'); assert.equal(r.code, 1); assert.match(r.text, /scripts\/speech first/); assert.ok(!existsSync(b.at('.config/talk-it-done/show.json')));
});
test('uninstall --purge waits while the speech programs still need the login it deletes', async () => {
  const b = box(); await b.run('install'); mkdirSync(b.at('.config/systemd/user'), { recursive: true }); writeFileSync(b.at('.config/systemd/user/talk-it-done-hears.service'), '');
  const r = await b.run('uninstall', '--purge'); assert.equal(r.code, 1); assert.match(r.text, /nothing was removed: run scripts\/speech --remove/); assert.ok(existsSync(b.at('.config/talk-it-done/config.json')));
  const n = await b.run('uninstall'); assert.equal(n.code, 0, n.text); assert.match(n.text, /scripts\/speech --remove takes them out/);
});
test('play-on-show: a small copy and a picture on the shelf, once for each video', () => {
  const b = box(), S = b.at('.local/state/talk-it-done/screen'), V = join(S, 'videos'), today = localDay(), film = b.at(`whats-new-${today}-night.mp4`), day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
  writeFileSync(b.at('bin/ffmpeg'), '#!/bin/bash\necho x >> "$HOME/ffmpeg.log"\necho "  Duration: 00:03:06.10, start" >&2\n[[ "$*" == *broken* ]] && { echo half > "${@: -1}"; exit 1; }\necho small > "${@: -1}"\n'); chmodSync(b.at('bin/ffmpeg'), 0o755); writeFileSync(film, 'big');
  const run = (...args) => spawnSync(join(REPO, 'scripts/play-on-show'), args, { env: b.env, encoding: 'utf8' }), list = () => JSON.parse(readFileSync(join(V, 'list.json'), 'utf8')), order = () => { const { at, ...o } = JSON.parse(readFileSync(join(S, 'video.json'), 'utf8')); return o; }, made = () => b.read('ffmpeg.log').length / 2;
  const there = () => readdirSync(V).sort(), whole = () => ['list.json', ...list().flatMap(v => [`${v.id}.jpg`, `${v.id}.mp4`])].sort();
  assert.match(run(film).stderr, /there is no screen/); mkdirSync(S, { recursive: true }); mkdirSync(b.at('.config/talk-it-done'), { recursive: true }); writeFileSync(b.at('.config/talk-it-done/screen.json'), '{}');
  assert.equal(run(film).stdout, 'handed to the Show\n'); const [v] = list(); assert.deepEqual([v.name, v.part, v.day, v.seconds], ["What's new", 'Night', today, 186]); assert.deepEqual(order(), { do: 'new', id: v.id }); assert.deepEqual(there(), whole());
  assert.match(run(film).stdout, /has had this one/); assert.equal(run(film, '--again').status, 0); assert.deepEqual(order(), { do: 'start', id: v.id }); assert.equal(made(), 2);
  assert.equal(run(b.at('none.mp4')).status, 1);
  // made again under the same name: the new one takes the place of the old one, and an older copy of it changes nothing
  const later = new Date(Date.now() + 60_000); utimesSync(film, later, later); run(film); assert.equal(list().length, 1); assert.notEqual(list()[0].id, v.id); assert.deepEqual(there(), whole());
  mkdirSync(b.at('copy')); const copy = b.at('copy', `whats-new-${today}-night.mp4`); writeFileSync(copy, 'big'); utimesSync(copy, day(0), day(0)); const n = made(); run(copy, '--shelf'); assert.equal(made(), n); assert.equal(list().length, 1);
  // many at once: one that fails and one that is too old stop nobody, and nothing half-made stays, not even that of a run that was stopped
  const at = (name, back) => { const f = b.at(name); writeFileSync(f, 'big'); utimesSync(f, day(back), day(back)); return f; }; writeFileSync(join(V, '.99999999.mp4'), 'half');
  const r = run(at('one.mp4', 1), at('broken.mp4', 1), at('ancient.mp4', 20), at('two.mp4', 13), '--shelf'); assert.equal(r.status, 1); assert.match(r.stdout, /ancient\.mp4 is older than 14 days: left out\n2 put on the shelf, 3 there now/); assert.match(r.stderr, /broken\.mp4/);
  assert.deepEqual(list().map(v => v.name), ["What's new", 'One', 'Two']); assert.deepEqual(there(), whole()); assert.deepEqual(order(), { do: 'shelf' });
});

// ---- scripts/headset, with a pretend Home Assistant, a pretend uv and a model that is only a name ----
async function withHome(body) {
  const { WebSocketServer } = await import('../service/node_modules/ws/wrapper.mjs'), { createHash } = await import('node:crypto');
  const home = { entities: [{ platform: 'wyoming', entity_id: 'assist_satellite.show', config_entry_id: 'show' }], states: { 'switch.talk_it_done_voice': 'on', 'select.talk_it_done_spare_speaker': 'assist_satellite.show', 'sensor.talk_it_done_pc': 'connected' }, did: [], open: 0 };
  const server = createServer((q, a) => { let t = ''; q.on('data', d => { t += d; }).on('end', () => {
    const json = d => { a.writeHead(200, { 'Content-Type': 'application/json' }); a.end(JSON.stringify(d)); }, u = q.url;
    if (home.down) return q.socket.destroy();
    if (u === '/auth/login_flow') return json({ flow_id: 'f' }); if (u === '/auth/login_flow/f') return json({ type: 'create_entry', result: 'code' }); if (u.startsWith('/auth/')) return json({ access_token: 'a', refresh_token: 'r' });
    if (u.startsWith('/api/config/config_entries/entry?')) return json(home.entities.map(e => ({ entry_id: e.config_entry_id })));
    if (u === '/api/config/config_entries/flow') { const e = JSON.parse(t).entry_id, there = !e ? {} : /^headset/.test(e) ? { host: '127.0.0.1', port: 16701 } : { host: '192.0.2.7', port: 16700 }; home.open += 1; return json({ type: 'form', flow_id: 'x', data_schema: ['host', 'port'].map(name => ({ name, required: true, ...(e && { description: { suggested_value: there[name] } }) })) }); }
    if (q.method === 'DELETE' && u.includes('/flow/')) { home.open -= 1; return json({}); }
    if (u === '/api/config/config_entries/flow/x') { home.open -= 1; home.did.push(`add ${JSON.parse(t).host}:${JSON.parse(t).port}`); home.entities.push({ platform: 'wyoming', entity_id: 'assist_satellite.headset_2', config_entry_id: 'headset' }); return json({ type: 'create_entry' }); }
    if (q.method === 'DELETE') { const id = u.split('/').at(-1); home.did.push(`remove ${id}`); home.entities = home.entities.filter(e => e.config_entry_id !== id); return json({}); }
    if (u.startsWith('/api/services/')) { const d = JSON.parse(t); if (home.broken) { a.writeHead(500); return a.end(); } home.did.push(`${u.slice(14)} ${d.option || d.entity_id}`); return json([]); }
    if (u.startsWith('/api/states/')) return json({ state: home.states[u.slice(12)] || 'idle' });
    return json({}); }); });
  new WebSocketServer({ server, path: '/api/websocket' }).on('connection', s => { s.send('{"type":"auth_required"}'); s.on('message', m => { const d = JSON.parse(m); s.send(JSON.stringify(d.type === 'auth' ? { type: 'auth_ok' } : { type: 'result', success: true, id: d.id, result: home.entities })); }); });
  await new Promise(r => server.listen(0, '127.0.0.1', r)); server.unref();
  const port = net.createServer(s => s.end()); await new Promise(r => { port.once('error', r); port.listen(16701, '127.0.0.1', r); }); port.unref();      // taken: then the installed one answers there
  const repo = join(ROOT, `copy${homes}`); cpSync(REPO, repo, { recursive: true }); writeFileSync(join(repo, 'scripts/home-assistant.mjs'), "import { appendFileSync } from 'node:fs'; import { existsSync } from 'node:fs'; appendFileSync(process.env.HOME + '/restarts', 'x'); if (existsSync(process.env.HOME + '/breaks')) process.exit(1);\n");
  const text = join(repo, 'scripts/headset.mjs'); writeFileSync(text, readFileSync(text, 'utf8').replace(/SUM = '\w+'/, `SUM = '${createHash('sha256').update('encoder').digest('hex').slice(0, 12)}'`));
  const b = box({ repo, more: { TALK_IT_DONE_HA: `http://127.0.0.1:${server.address().port}` } }), put = (p, t = '') => { mkdirSync(dirname(b.at(p)), { recursive: true }); writeFileSync(b.at(p), t); };
  b.env.TALK_IT_DONE_WINDOWS_PYTHON = b.at('python.exe'); put('python.exe'); put('bin/uv', '#!/bin/bash\necho "$TMPDIR $*" >> "$HOME/uv.log"\nwhile [ "$1" != --target ]; do shift; done; mkdir -p "$2"\n'); chmodSync(b.at('bin/uv'), 0o755);
  put('.local/share/talk-it-done/speech/venv/bin/python'); for (const u of ['hears', 'speaks']) put(`.config/systemd/user/talk-it-done-${u}.service`);
  for (const f of ['encoder', 'decoder', 'joiner']) put(`.cache/talk-it-done-headset/model/${f}-epoch-12-avg-2-chunk-16-left-64.int8.onnx`, f); put('.cache/talk-it-done-headset/model/tokens.txt');
  for (const d of [b.at('.local/share/talk-it-done/home-assistant/custom_components'), join(repo, 'ha/custom_components/talk_it_done')]) mkdirSync(d, { recursive: true }); symlinkSync(join(repo, 'ha/custom_components/talk_it_done'), b.at('.local/share/talk-it-done/home-assistant/custom_components/talk_it_done'));
  await b.run('install'); put('.config/talk-it-done/home-assistant.json', '{"username":"u","password":"hunter2"}'); put('.config/talk-it-done/show.json', '{"address":"192.0.2.7","speakerBefore":"none"}');
  try { await body({ ...b, put, ha: home, repo }); } finally { server.closeAllConnections(); server.close(); port.close(); }
}
test('headset: installed, installed again, beside the Show, and taken out without a trace', () => withHome(async b => {
  const before = b.config(), r = await b.run('headset', '--name', 'Blue Buds', '--name', 'Red Buds'); assert.equal(r.code, 0, r.text);
  assert.deepEqual(b.ha.did, ['add 127.0.0.1:16701', 'switch/turn_on switch.talk_it_done_voice']); assert.equal(b.read('restarts'), 'x');
  assert.deepEqual(b.config(), { ...before, show: 'assist_satellite.show' }); assert.equal(mode(b.at('.config/talk-it-done/config.json')), '600');
  assert.deepEqual(JSON.parse(b.read('.config/talk-it-done/headset.json')), { headsets: ['Blue Buds', 'Red Buds'], entity: 'assist_satellite.headset_2', show: 'assist_satellite.show' });
  const unit = b.read('.config/systemd/user/talk-it-done-headset.service'), home = `${b.home}/.local/share/talk-it-done/headset`;
  for (const l of [`Environment="PYTHONPATH=${home}/lib"`, 'UMask=0077', 'CPUWeight=50', 'Restart=always', 'RestartSec=5', 'WantedBy=default.target']) assert.ok(unit.split('\n').includes(l), l);
  assert.ok(unit.includes(`ExecStart="${b.home}/.local/share/talk-it-done/speech/venv/bin/python" "${b.repo}/service/headset/headset.py" "--port" "16701"`) && unit.includes(`"--python" "${b.at('python.exe')}" "--packages" "${home}/win"`), unit);
  assert.match(b.read('uv.log'), /\n\/dev\/shm pip install .*--python-platform windows .*--no-cache/); assert.ok(b.calls().includes('restart talk-it-done.service')); assert.doesNotMatch(r.text, /hunter2/); assert.ok(!r.text.includes(before.secret));

  const two = await b.run('headset'); assert.equal(two.code, 0, two.text); assert.equal(b.ha.did.filter(d => d.startsWith('add')).length, 1); assert.equal(b.read('uv.log').trim().split('\n').length, 2);
  const states = [[{ call: 'Teams' }, /PASS .*Teams uses a microphone/], [{ music: true }, /PASS .*music plays/], [{ headset: null }, /PASS .*none is connected/], [{ voice: false }, /PASS .*Voice is off/], [{}, /PASS .*Blue Buds listens/]];
  for (const [s, re] of states) { b.put('.local/state/talk-it-done/headset.json', JSON.stringify({ homeAssistant: true, voice: true, headset: 'Blue Buds', call: null, music: false, mic: true, ...s })); assert.match((await b.run('doctor')).text, re); }
  assert.match((await b.run('uninstall', '--purge')).text, /run scripts\/headset --remove, then scripts\/show --remove/);

  const out = await b.run('headset', '--remove'); assert.equal(out.code, 0, out.text); assert.equal(b.ha.did.at(-1), 'remove headset'); assert.deepEqual(b.config(), before);
  for (const p of ['.config/talk-it-done/headset.json', '.config/systemd/user/talk-it-done-headset.service', '.local/share/talk-it-done/headset', '.local/state/talk-it-done/headset.json']) assert.ok(!existsSync(b.at(p)), p);
  assert.doesNotMatch((await b.run('doctor')).text, /the headset/); assert.equal((await b.run('headset', '--remove')).code, 0);
}));
test('headset: taking the Show out leaves it, and a "show" of their own stays', () => withHome(async b => {
  const cfg = b.at('.config/talk-it-done/config.json'); writeFileSync(cfg, JSON.stringify({ ...b.config(), show: 'assist_satellite.mine' })); await b.run('headset', '--name', 'Blue Buds'); assert.equal(b.config().show, 'assist_satellite.mine'); assert.equal(restarts(b), 1, 'Talk It Done is new too');
  b.ha.entities.reverse(); const r = await b.run('show', '--remove'); assert.equal(r.code, 0, r.text); assert.equal(b.ha.did.at(-1), 'remove show'); assert.deepEqual(b.ha.entities.map(e => e.config_entry_id), ['headset']);
  await b.run('headset', '--remove'); assert.equal(b.config().show, 'assist_satellite.mine');
}));
const owes = b => { const { voice, restart } = JSON.parse(b.read('.config/talk-it-done/headset.json')); return { voice, restart }; }, restarts = b => b.calls().filter(c => c === 'restart talk-it-done.service').length;
test('headset: an install that broke off is run again: one entry in Home Assistant, Voice back, and no restart forgotten', () => withHome(async b => {
  // It broke off after Home Assistant had it, before headset.json did; and once somebody added it twice
  for (const id of ['headset', 'headset2']) b.ha.entities.push({ platform: 'wyoming', entity_id: `assist_satellite.${id}`, config_entry_id: id });
  b.put('breaks'); b.ha.broken = true; const one = await b.run('headset', '--name', 'Blue Buds'); assert.equal(one.code, 1); assert.match(one.text, /Voice is still off/); assert.equal(owes(b).voice, true);
  b.ha.states['switch.talk_it_done_voice'] = 'off'; b.ha.broken = false; const two = await b.run('headset', '--name', 'Blue Buds'); assert.equal(two.code, 1); assert.deepEqual(b.ha.did, ['switch/turn_on switch.talk_it_done_voice'], 'also when it breaks off'); assert.equal(owes(b).voice, undefined);
  rmSync(b.at('breaks')); b.put('.local/state/talk-it-done/state.json', '{"asked":{}}'); const n = restarts(b);
  const three = await b.run('headset', '--name', 'Blue Buds'); assert.equal(three.code, 0, three.text); assert.ok(!b.ha.did.some(d => d.startsWith('add'))); assert.equal(b.ha.did.at(-1), 'remove headset2'); assert.equal(JSON.parse(b.read('.config/talk-it-done/headset.json')).entity, 'assist_satellite.headset');
  assert.equal(b.ha.open, 0, 'no form is left open'); assert.equal(restarts(b), n + 1); assert.deepEqual(owes(b), { voice: undefined, restart: undefined });
  // config.json had its line, and the restart was still to come
  b.put('.config/talk-it-done/headset.json', JSON.stringify({ ...JSON.parse(b.read('.config/talk-it-done/headset.json')), restart: true })); await b.run('headset', '--name', 'Blue Buds'); assert.equal(restarts(b), n + 2); assert.equal(owes(b).restart, undefined); await b.run('headset', '--name', 'Blue Buds'); assert.equal(restarts(b), n + 2);
  b.ha.entities.push({ platform: 'wyoming', entity_id: 'assist_satellite.headset3', config_entry_id: 'headset3' }); const out = await b.run('headset', '--remove'); assert.equal(out.code, 0, out.text); assert.deepEqual(b.ha.entities.map(e => e.config_entry_id), ['show']);
}));
test('headset: taken out while Home Assistant does not run, all here is gone at once, and what stays there is named', () => withHome(async b => {
  await b.run('headset', '--name', 'Blue Buds'); const unit = b.at('.config/systemd/user/talk-it-done-headset.service'); b.ha.down = true; const r = await b.run('headset', '--remove'); assert.equal(r.code, 0, r.text); assert.match(r.text, /was not reached, so it keeps the entry of the headset/); assert.ok(b.calls().includes('disable --now talk-it-done-headset.service') && !existsSync(unit), r.text); assert.ok(b.ha.entities.some(e => e.config_entry_id === 'headset'));
  assert.ok(!existsSync(b.at('.config/talk-it-done/headset.json')));
}));
test('headset: nothing is changed when Home Assistant takes Talk It Done from another folder, or the Windows disk is full', () => withHome(async b => {
  const link = b.at('.local/share/talk-it-done/home-assistant/custom_components/talk_it_done'), was = snapshot(b.home); b.env.TALK_IT_DONE_ROOM_MB = '99999999'; let r = await b.run('headset', '--name', 'Blue Buds'); assert.equal(r.code, 1); assert.match(r.text, /Windows disk has \d+ MB free, and 99999999 are needed/); assert.deepEqual(snapshot(b.home), was);
  delete b.env.TALK_IT_DONE_ROOM_MB; rmSync(link); symlinkSync(b.at('bin'), link); r = await b.run('headset', '--name', 'Blue Buds'); assert.equal(r.code, 1); assert.match(r.text, /takes Talk It Done from ~\/bin, not from/); assert.deepEqual(snapshot(b.home), was); assert.deepEqual(b.ha.did, []);
}));
test('headset: without the speech programs or Python for Windows nothing is changed', async () => {
  const b = box({ more: { TALK_IT_DONE_WINDOWS_PYTHON: '/nowhere/python.exe' } }), was = snapshot(b.home), r = await b.run('headset', '--name', 'Blue Buds'); assert.equal(r.code, 1); assert.match(r.text, /run .*scripts\/speech first/); assert.deepEqual(snapshot(b.home), was);
});
