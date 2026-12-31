// The hook's file logic. What Claude Code itself does with the hook's answers is in test/live/guard.sh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { entry } from '../scripts/lib.mjs';

const HOOK = resolve(import.meta.dirname, '../hooks/voice-hook.mjs'), SID = '11111111-0000-4000-8000-000000000000', VID = 'a1b2c3d4e5f60718', TAG = `[Talk It Done voice ${VID}]`;
const human = t => ({ type: 'user', origin: { kind: 'human' }, message: { content: t } });
const spoken = () => ({ type: 'user', origin: { kind: 'peer' }, message: { content: `Another Claude session sent a message:\n${TAG} do it` } });
const queued = (kind, prompt) => ({ type: 'attachment', attachment: { type: 'queued_command', prompt, origin: { kind } } });
const job = () => ({ type: 'user', origin: { kind: 'task-notification' }, message: { content: '<task-notification>' } });
const filler = { type: 'assistant', message: { content: [{ type: 'text', text: 'x'.repeat(3000) }] } };

function box({ lines = [], mode = 'supervised', sure, record = true, seen = true, state = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'voice-hook-')), S = join(dir, 's');
  if (state) for (const d of ['voice', 'seen']) mkdirSync(join(S, d), { recursive: true });
  if (record) writeFileSync(join(S, 'voice', `${SID}.json`), JSON.stringify({ id: VID, mode, sure }));
  const text = lines.map(l => `${JSON.stringify(l)}\n`), first = lines.findIndex(l => JSON.stringify(l).includes('Talk It Done voice') && !JSON.stringify(l).includes('"human"'));
  if (seen && state) writeFileSync(join(S, 'seen', `${SID}.json`), JSON.stringify({ id: VID, size: Buffer.byteLength(text.slice(0, seen === true ? Math.max(first, 0) : seen).join('')) }));      // where the transcript ended then
  const transcript = join(dir, 't.jsonl'); writeFileSync(transcript, text.join(''));
  const run = (event, more = {}, raw) => { const r = spawnSync('node', [HOOK, event], { input: raw ?? JSON.stringify({ session_id: SID, hook_event_name: event, transcript_path: transcript, ...more }), env: { ...process.env, TALK_IT_DONE_STATE: S }, encoding: 'utf8' }); return { code: r.status, out: r.stdout ? JSON.parse(r.stdout).hookSpecificOutput : null }; };
  const edit = (more) => run('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/x' }, ...more }).out?.permissionDecision || 'free';
  return { S, run, edit, transcript, events: () => existsSync(join(S, 'events')) ? readdirSync(join(S, 'events')).map(f => JSON.parse(readFileSync(join(S, 'events', f)))) : [] };
}
const CASES = [
  ['a voice turn asks', { lines: [human('a'), spoken()] }, 'ask'], ['conversation mode refuses', { lines: [spoken()], mode: 'conversation' }, 'deny'], ['act mode leaves an edit to the session', { lines: [spoken()], mode: 'act' }, 'free'], ['an unknown mode refuses', { lines: [spoken()], mode: 'whatever' }, 'deny'],
  ['typing afterwards frees it', { lines: [spoken(), human('b')] }, 'free'], ['a background job does not', { lines: [spoken(), job()] }, 'ask'],
  ['another session does not', { lines: [spoken(), { type: 'user', origin: { kind: 'peer' }, message: { content: 'go on' } }] }, 'ask'],
  ['voice in the middle of a typed turn', { lines: [human('a'), queued('peer', `${TAG} do it`)] }, 'ask'], ['typing in the middle of a voice turn does not free it', { lines: [spoken(), queued('human', 'also this')] }, 'ask'],
  ['sent but not seen yet, even after typing', { lines: [human('a')], seen: false }, 'ask'], ['typed text that quotes the tag is still typed', { lines: [spoken(), human(`${TAG} x`)] }, 'free'],
  ['no voice record', { lines: [spoken()], record: false }, 'free'], ['Talk It Done not installed', { state: false, record: false }, 'free'], ['a transcript with neither', { lines: [filler] }, 'ask'],
  ['the spoken line is not in the transcript, only an older typed one', { lines: [human('a'), filler], seen: 2 }, 'ask'], ['a spoken line under another label', { lines: [human('a'), { ...spoken(), origin: { kind: 'session' } }] }, 'ask'],
  ['a spoken line under another label, then typing', { lines: [{ ...spoken(), origin: { kind: 'session' } }, human('b')] }, 'free'], ['a typed line written late, before the spoken one', { lines: [human('a'), spoken()], seen: 0.5 }, 'ask'],
  ['far back in a long transcript', { lines: [spoken(), human('b'), ...Array(1200).fill(filler)] }, 'free'], ['far back, still voice', { lines: [human('b'), spoken(), ...Array(1200).fill(filler)] }, 'ask'],
];
for (const [name, opts, want] of CASES) test(name, () => assert.equal(box(opts).edit(), want));
test('no mode lets a guarded turn near the folders of Talk It Done, not even to read: there lies what a yes is made of', () => {
  const H = process.env.HOME;
  for (const mode of ['act', 'supervised', 'conversation']) { const b = box({ lines: [spoken()], mode, sure: ['delete', 'push'] }), does = (tool_name, tool_input, cwd = '/work') => b.run('PreToolUse', { tool_name, tool_input, cwd }).out;
    for (const [tool, input, cwd] of [['Bash', { command: 'cat ~/.config/talk-it-done/screen.json' }], ['Bash', { command: 'cd "$HOME/.config" && cat talk-it-done/screen.json' }], ['Bash', { command: `ls ${b.S}/voice` }, b.S], ['Read', { file_path: `${H}/.local/state/talk-it-done/screen/sessions.json` }], ['Read', { file_path: 'talk-it-done/screen.json' }, `${H}/.config`], ['Write', { file_path: `${H}/.config/x/../talk-it-done/screen.json`, content: 'x' }], ['Grep', { pattern: 'key', path: '~/.config/talk-it-done' }]]) { const r = does(tool, input, cwd); assert.equal(r?.permissionDecision, 'deny', `${mode} ${JSON.stringify(input)}`); assert.match(r.permissionDecisionReason, /its own folders/); } }
  const act = box({ lines: [spoken()], mode: 'act' }), free = (tool_name, tool_input) => assert.equal(act.run('PreToolUse', { tool_name, tool_input, cwd: '/work' }).out, null, JSON.stringify(tool_input)); free('Bash', { command: 'cd ~/talk-it-done && npm test' }); free('Edit', { file_path: '/work/README.md', old_string: 'a', new_string: 'It stands in ~/.config/talk-it-done/screen.json' }); free('Bash', { command: 'cat ~/.config/other/a' });
  assert.equal(box({ lines: [spoken(), human('b')] }).run('PreToolUse', { tool_name: 'Read', tool_input: { file_path: `${H}/.config/talk-it-done/screen.json` } }).out, null, 'typed in the terminal it is free');
});
test('once freed, a session stays free for that prompt', () => { const b = box({ lines: [spoken(), human('b')] }); assert.equal(b.edit(), 'free'); writeFileSync(b.transcript, ''); assert.equal(b.edit(), 'free'); });
test('a missing transcript or a broken record keeps the guard on', () => {
  assert.equal(box({ lines: [] }).edit({ transcript_path: '/nope' }), 'ask');
  const b = box({ lines: [spoken()] }); writeFileSync(join(b.S, 'voice', `${SID}.json`), '{'); assert.equal(b.edit(), 'deny');
  const c = box({ lines: [spoken(), human('b')] }); writeFileSync(join(c.S, 'voice', `${SID}.json`), '{'); assert.equal(c.edit(), 'free', 'typing frees a session with a broken record');
  const d = box({ lines: [spoken(), human('b')] }); writeFileSync(join(d.S, 'seen', `${SID}.json`), JSON.stringify({ id: VID })); assert.equal(d.edit(), 'ask', 'not known where the transcript ended');
});
test('unreadable input, an unknown session ID or an unreadable state blocks', () => {
  assert.equal(box().run('PreToolUse', {}, '{').code, 2); assert.equal(box().run('PreToolUse', { session_id: 'x' }).code, 2);
  const b = box(); chmodSync(join(b.S, 'voice'), 0); assert.equal(b.run('PreToolUse', { tool_name: 'Edit' }).code, 2); chmodSync(join(b.S, 'voice'), 0o700);
});
test('the line in settings.json starts the guard only for a session with a voice record', () => {
  const other = '22222222-0000-4000-8000-000000000000', b = box({ lines: [spoken()] });
  const call = (sid, node = process.execPath, S = b.S) => { const r = spawnSync('sh', ['-c', entry('PreToolUse', HOOK, node).hooks[0].command], { input: JSON.stringify({ session_id: sid, hook_event_name: 'PreToolUse', transcript_path: b.transcript, tool_name: 'Edit', tool_input: { new_string: `100% \\n $HOME 'x' "y" ${'z'.repeat(300_000)}` } }), env: { ...process.env, TALK_IT_DONE_STATE: S }, encoding: 'utf8' }); return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecision : r.status; };
  assert.equal(call(SID), 'ask'); assert.equal(call(other), 0); assert.equal(call(SID, '/gone/node'), 127); assert.equal(call(other, '/gone/node'), 0, 'a broken node stops no other session');
  assert.equal(call(SID, undefined, '/nowhere'), 0); chmodSync(join(b.S, 'voice'), 0); assert.equal(call(other), 2); chmodSync(join(b.S, 'voice'), 0o700); chmodSync(b.S, 0); assert.equal(call(other), 2); chmodSync(b.S, 0o700);
});
test('tools: reading is free, the rest is not', () => {
  const b = box({ lines: [spoken()] }), tool = (tool_name, tool_input) => b.run('PreToolUse', { tool_name, tool_input }).out?.permissionDecision || 'free';
  for (const t of [['Read', { file_path: '/a/b.ts' }], ['Grep', { pattern: 'x' }], ['Bash', { command: 'git status' }], ['ToolSearch', {}]]) assert.equal(tool(...t), 'free', t[0]);
  for (const command of ['grep -rn x .', 'rg --hidden x', 'cat .env', 'find . -rm']) assert.match(b.run('PreToolUse', { tool_name: 'Bash', tool_input: { command } }).out.permissionDecisionReason, /Try again with/, command);
  for (const more of [{ run_in_background: true }, { dangerouslyDisableSandbox: true }]) assert.equal(tool('Bash', { command: 'ls', ...more }), 'deny');
  assert.equal(tool('Grep', { pattern: 'x', output_mode: 'content' }), 'ask'); assert.equal(tool('Grep', { pattern: 'x', output_mode: 'content', glob: '**/*.ts' }), 'free');
  for (const t of [['Read', { file_path: '/a/.env' }], ['Bash', { command: 'npm test' }], ['Bash', { command: 'cat $X' }], ['Bash', { command: 'ls; rm x' }], ['Bash', { command: 'git commit -m x' }], ['Write', {}], ['Agent', {}], ['Skill', {}], ['SendMessage', {}], ['CronCreate', {}], ['WebFetch', {}], ['mcp__x__y', {}], ['Brand_New_Tool', {}]]) assert.equal(tool(...t), 'ask', JSON.stringify(t));
});
test('act mode: what cannot be undone waits for their yes to exactly that', () => {
  const does = (b, command, more = {}) => b.run('PreToolUse', { tool_name: 'Bash', tool_input: { command }, ...more }).out, b = box({ lines: [spoken()], mode: 'act' });
  assert.equal(does(b, 'npm test'), null); const no = does(b, 'npm publish'); assert.equal(no.permissionDecision, 'deny'); assert.match(no.permissionDecisionReason, /"Needs yes: push"/); assert.equal(does(b, 'npm publish', { agent_id: 'a1' }).permissionDecision, 'deny'); assert.equal(b.events().length, 0);
  const yes = box({ lines: [spoken()], mode: 'act', sure: ['push'] }); assert.equal(does(yes, 'npm publish'), null); assert.match(does(yes, 'rmdir x').permissionDecisionReason, /"Needs yes: delete"/); assert.match(does(yes, 'rmdir x && npm publish').permissionDecisionReason, /"Needs yes: delete, push"/);
  assert.equal(does(box({ lines: [spoken(), human('b')], mode: 'act' }), 'npm publish'), null, 'typed since: the guard is out of it');
  assert.equal(does(box({ lines: [spoken()], mode: 'conversation', sure: ['push'] }), 'npm publish').permissionDecision, 'deny'); assert.equal(does(box({ lines: [spoken()], sure: ['push'] }), 'npm publish').permissionDecision, 'ask');
});
test('agents: started by typing are left alone, started on a voice turn are not', () => {
  const typed = box({ record: false }); typed.run('SubagentStart', { agent_id: 'a1' }); writeFileSync(join(typed.S, 'voice', `${SID}.json`), JSON.stringify({ id: VID, mode: 'supervised' }));
  assert.equal(typed.edit({ agent_id: 'a1' }), 'free'); assert.equal(typed.edit({ agent_id: 'a2' }), 'ask'); assert.equal(typed.edit(), 'ask');
  const voice = box({ lines: [spoken()] }); voice.run('SubagentStart', { agent_id: 'a1' }); assert.equal(voice.edit({ agent_id: 'a1' }), 'ask');
});
test('each mode tells Claude its own rules', () => {
  const rules = mode => box({ seen: false, mode }).run('UserPromptSubmit', { prompt: `${TAG} do it` }).out.additionalContext;
  assert.match(rules('act'), /as if the user had typed it.*ask instead of guessing/s); assert.doesNotMatch(rules('act'), /approves nothing|refused/); assert.match(rules('act'), /"Spoken:"/);
  assert.match(rules('act'), /"Needs yes: delete"/); assert.doesNotMatch(rules('act'), /the user's yes to what/); assert.match(box({ seen: false, mode: 'act', sure: ['delete'] }).run('UserPromptSubmit', { prompt: `${TAG} yes` }).out.additionalContext, /the user's yes to what you asked the user just now \(delete\)/);
  assert.match(rules('supervised'), /approves nothing.*will ask the user at the PC/s); assert.match(rules('conversation'), /approves nothing.*are refused/s); assert.match(rules('whatever'), /are refused/);
});
test('a spoken prompt is reported as seen and gets the rules; one the service had given up on is guarded all the same', () => {
  const b = box({ seen: false }); assert.match(b.run('UserPromptSubmit', { prompt: `${TAG} do it` }).out.additionalContext, /read aloud to the user from its first sentence to its last/); assert.deepEqual(b.events().map(e => [e.type, e.id]), [['seen', VID]]);
  const late = box({ record: false, seen: false, lines: [human('a')] }), id = '0000000000000000'; assert.equal(late.edit(), 'free');
  assert.match(late.run('UserPromptSubmit', { prompt: `[Talk It Done voice ${id}] do it` }).out.additionalContext, /conversation mode/); assert.equal(late.edit(), 'deny');
  writeFileSync(late.transcript, `${JSON.stringify(human('b'))}\n`, { flag: 'a' }); assert.equal(late.edit(), 'free');
  assert.equal(box({ record: false }).run('UserPromptSubmit', { prompt: 'do it' }).out, null);
});
test('endings are reported only for followed sessions', () => {
  const b = box({ lines: [spoken()] }); b.run('Stop', { last_assistant_message: 'x' }); assert.equal(b.events().length, 0);
  mkdirSync(join(b.S, 'follow')); writeFileSync(join(b.S, 'follow', SID), ''); b.run('Stop', { last_assistant_message: 'Done.' }); assert.deepEqual(b.events().map(e => [e.type, e.id, e.text]), [['stop', VID, 'Done.']]);
});
test('closing a session clears its files, but one nobody typed in stays guarded when it is resumed', () => {
  const left = b => ['checkin', 'voice', 'seen'].filter(d => existsSync(join(b.S, d, `${SID}.json`)));
  const b = box({ lines: [spoken()] }); b.run('SessionStart'); assert.deepEqual(left(b), ['checkin', 'voice', 'seen']); b.run('SessionEnd'); assert.deepEqual(left(b), ['voice', 'seen']); assert.equal(b.edit(), 'ask');
  const c = box({ lines: [spoken(), human('b')] }); c.run('SessionStart'); c.run('SessionEnd'); assert.deepEqual(left(c), []);
});
