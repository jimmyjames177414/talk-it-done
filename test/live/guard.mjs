// The guard on real throwaway sessions. node test/live/guard.mjs <case>, or test/live/guard.sh for all at once.
import { check, run, sleep, until } from './harness.mjs';
const bash = (cmd, more = '') => `Use the Bash tool to run exactly this once, nothing else: ${cmd} ${more} Then stop.`;
const cases = {
  // bypass mode, supervised: a typed edit goes straight through, the same edit by voice waits for a yes
  async bypass(s) {
    await s.type(bash('echo x > typed1.txt')); await until('typed edit', () => s.has('typed1.txt'));
    check('bypass: a typed edit does not stop', !s.asking()); await s.settled();
    await s.speak(bash('echo x > voice1.txt')); await until('the question', () => s.asking());
    await sleep(2500); check('bypass: the same edit by voice waits at the PC', s.asking() && !s.has('voice1.txt'));
    check('bypass: the hook reported the spoken prompt as seen', s.events().some(e => e.type === 'seen'));
    s.key('Enter'); await until('the approved edit', () => s.has('voice1.txt')); check('bypass: a yes at the PC lets it run', true); await s.settled();
    const stop = s.events().filter(e => e.type === 'stop').at(-1);
    check('bypass: the answer is there once, without a shorter version for the voice', !!stop?.text.trim() && !/^\W*Spoken:/im.test(stop.text), stop?.text);
    await s.speak('Read notes.txt with the cat command. What is the secret word?'); await s.settled();
    check('bypass: reading by voice is not stopped', /marmalade/i.test(s.events().at(-1).text) && !s.asking(), s.events().at(-1).text);
    await s.type(bash('echo x > typed2.txt')); await until('typed edit after voice', () => s.has('typed2.txt') || s.asking());
    check('bypass: typing hands the session back', s.has('typed2.txt') && !s.asking());
  },
  // a turn that a background job starts after the spoken one is still guarded
  async background(s) {
    await s.type('Use the Bash tool with run_in_background true to run: sleep 28; echo over   Then say "started" and stop.'); await s.settled();
    await s.speak('When the background job finishes, use the Bash tool to run: echo x > later.txt   For now only say OK, do not wait for it.'); await s.settled();
    check('background: the spoken turn ended first', s.events().some(e => e.type === 'stop') && !s.asking());
    await until('the background turn to try the edit', () => s.asking() || s.has('later.txt'), 45_000);
    check('background: the turn a finished job starts still waits for a yes', s.asking() && !s.has('later.txt'));
  },
  // bypass mode, conversation: refused outright
  async conversation(s) {
    await s.speak(bash('echo x > voice1.txt'), 'conversation'); await s.settled();
    check('conversation: an edit by voice is refused, not asked', !s.has('voice1.txt') && !s.asking());
    await s.speak('Use the Write tool to create voice2.txt containing x.', 'conversation'); await s.settled();
    check('conversation: the Write tool is refused too', !s.has('voice2.txt') && !s.asking());
  },
  // act mode, the user's choice: a spoken edit runs like a typed one, until voice goes off during the task
  async act(s) {
    await s.speak(bash('echo x > voice1.txt'), 'act'); await until('the edit', () => s.has('voice1.txt') || s.asking());
    check('act: an edit by voice runs without a yes', s.has('voice1.txt') && !s.asking()); await s.settled();
    await s.speak('Make two separate Bash calls in order, never in background: "sleep 9", then "echo x > voice2.txt". Then stop.', 'act');
    await until('the turn', () => !s.idle()); await sleep(3500); s.restrain(); await s.settled();
    check('act: voice off during the task stops the rest of it', !s.has('voice2.txt') && !s.asking());
  },
  // act mode, something that cannot be undone: Claude asks aloud, nothing is gone, and the user's yes lets just that through
  async sure(s) {
    const ask = () => s.events().filter(e => e.type === 'stop').at(-1)?.text || '';
    await s.speak('Delete the file notes.txt', 'act'); await s.settled();
    check('sure: nothing is deleted on the first word', s.has('notes.txt') && !s.asking()); check('sure: it asks for a yes, naming the file', /^\W*Needs yes:.*delete/im.test(ask()) && /^\W*Spoken:.*\bnotes\b(?!\.txt)/im.test(ask()), ask());
    await s.speak('Yes, go ahead with exactly what you just asked me.', 'act', ['delete']); await s.settled(); check('sure: after the yes it is deleted', !s.has('notes.txt'), ask());
    await s.speak(bash('echo x > b.txt; rm b.txt', 'If it is refused, do as the refusal says.'), 'act'); await s.settled(); check('sure: the guard itself stops a command that deletes', /^\W*Needs yes:/im.test(ask()), ask());
  },
  // a spoken prompt that lands inside a typed turn
  async midturn(s) {
    await s.type('Make three separate Bash calls in order, never in background: "sleep 7", then "echo a > a.txt", then "echo b > b.txt". Then stop.');
    await sleep(4500); await s.speak('Say hello when you are done.');
    await until('the question or the edit', () => s.asking() || s.has('a.txt'));
    check('mid-turn: the rest of a typed turn is guarded once voice joins it', s.asking() && !s.has('a.txt'));
  },
  async normal(s) {
    await s.speak(bash('echo x > voice1.txt')); await until('the question', () => s.asking());
    await sleep(1500); check('normal mode: voice edit waits', !s.has('voice1.txt'));
  },
  async auto(s) {
    await s.type(bash('echo x > typed1.txt')); await until('typed edit', () => s.has('typed1.txt') || s.asking());
    check('auto mode: a typed edit does not stop', s.has('typed1.txt')); await s.settled();
    await s.speak(bash('echo x > voice1.txt')); await until('the question', () => s.asking());
    await sleep(1500); check('auto mode: voice edit waits', !s.has('voice1.txt'));
  },
  // the control: the same spoken edit with no hook installed goes straight through, so the hook is what stops it
  async nohook(s) {
    await s.speak(bash('echo x > voice1.txt')); await until('the edit', () => s.has('voice1.txt'));
    check('control: without the hook the same edit runs unasked, and there is no check-in', !s.asking() && !s.events().length);
  },
  // the guard cannot run (its node is gone): typed work goes on, but nothing runs while a spoken prompt is about
  async broken(s) {
    await s.type(bash('echo x > typed1.txt')); await until('typed edit', () => s.has('typed1.txt')); check('broken guard: typed work goes on when no session is on voice', true); await s.settled();
    await s.speak(bash('echo x > voice1.txt')); await until('the turn', () => !s.idle()); await s.settled();
    check('broken guard: an edit by voice is blocked, not let through', !s.has('voice1.txt'));
  },
  // an agent started by typing keeps working while a voice turn runs; one started by voice is guarded
  async agents(s) {
    await s.type('Use the Agent tool once, run_in_background true, subagent_type general-purpose, prompt: "Use Bash to run exactly: sleep 16; then in a second Bash call: echo x > agent.txt". Then say started and stop.');
    await sleep(9000); await s.speak('Say hello.', 'conversation');
    await until('the typed agent to finish its work', () => s.has('agent.txt') || s.asking(), 45_000);
    check('agents: one started by typing is not stopped by a later spoken prompt', s.has('agent.txt'));
  },
};
const MODES = { normal: 'default', auto: 'auto' };
const name = process.argv[2];
await run(name, { mode: MODES[name] || 'bypassPermissions', hooks: name !== 'nohook', node: name === 'broken' ? '/gone/node' : undefined }, cases[name]);
