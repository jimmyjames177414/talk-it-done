// A question with choices, for real: one throwaway session (Haiku), the two programs and a Chrome. Does the question stand in the terminal while the hook waits, does an answer from each side
// count, and is no hook left after it? Two or three minutes. An update of Claude Code can change this: run it again then.
// node test/live/question.mjs    It prints where its pictures lie
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { hash } from '../../service/src/browser.mjs';
import { createSessions } from '../../service/src/sessions.mjs';
import { startChrome } from '../chrome.mjs';
import { ROOT, check, hookSettings, run, sleep, until } from './harness.mjs';

mkdirSync(ROOT, { recursive: true, mode: 0o700 });
const home = mkdtempSync(join(ROOT, 'question-')), at = (...p) => join(home, ...p), state = at('.local/state/talk-it-done'), KEY = 'k'.repeat(43), CODE = 'c'.repeat(43), kids = [];
const put = (p, d) => { mkdirSync(dirname(at(p)), { recursive: true, mode: 0o700 }); writeFileSync(at(p), JSON.stringify(d), { mode: 0o600 }); };
const port = await new Promise(r => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
put('.config/talk-it-done/config.json', { secret: 'a'.repeat(64) }); put('.config/talk-it-done/screen.json', { browser: { port, key: KEY, typing: true, mode: 'act' } }); mkdirSync(at('pictures'));
let chrome, log = '';
const program = n => { const p = spawn(process.execPath, [resolve(import.meta.dirname, `../../service/src/${n}.mjs`)], { env: { HOME: home, PATH: process.env.PATH } }); kids.push(p); for (const o of [p.stdout, p.stderr]) o.on('data', d => { log += d; }); };
// The hooks of this run, by the folder in their surroundings
const hooks = () => execFileSync('ps', ['-eo', 'pid=,args='], { encoding: 'utf8' }).split('\n').filter(l => /question-hook\.mjs/.test(l)).map(l => l.trim().split(' ')[0]).filter(p => { try { return readFileSync(`/proc/${p}/environ`, 'utf8').includes(`TALK_IT_DONE_STATE=${state}`); } catch { return false; } });
const FRUIT = 'Call the AskUserQuestion tool now, exactly once, with one question: "Which fruit?" header "Fruit", options "Apple" (description "Red and crisp") and "Pear" (description "Soft and sweet"), multiSelect false.', AFTER = ' After the result reply with one line: ANSWER WAS and what you were told. Never ask again in this turn.';

await run('question', { state, env: { TALK_IT_DONE_CONFIG: at('.config/talk-it-done/config.json') } }, async s => {
  const real = join(homedir(), '.claude'); mkdirSync(at('.claude/sessions'), { recursive: true }); symlinkSync(join(real, 'projects'), at('.claude/projects')); put('.claude/settings.json', { hooks: hookSettings() });
  for (const f of readdirSync(join(real, 'sessions'))) if (f.startsWith(`${s.reg().pid}.`)) symlinkSync(join(real, 'sessions', f), at('.claude/sessions', f));
  program('screen'); await until('the page', () => fetch(`http://127.0.0.1:${port}/`).then(r => r.ok, () => false)); await until('its folder', () => existsSync(join(state, 'screen'))); program('main'); await until('somebody can answer', () => existsSync(join(state, 'questions/on')) && existsSync(join(state, 'status.json')));
  writeFileSync(join(state, 'screen/code.json'), JSON.stringify({ hash: hash(CODE).toString('hex'), until: Date.now() + 60_000 }));
  chrome = await startChrome(`http://127.0.0.1:${port}/#code=${CODE}`, at('chrome'), ['--window-size=1200,900']); const tab = chrome.first, IN = "document.querySelector('iframe').contentWindow";
  await until('the page with the session', () => tab(`!!${IN}.fed&&!!${IN}.oneOpen&&${IN}.oneOpen('${s.id}')==='${s.id}'`).catch(() => false), 30_000);
  const says = re => until(`the page to say ${re}`, async () => re.test(await tab("document.querySelector('#type .st').innerText")), 15_000), open = () => tab("!document.querySelector('#type .quest').hidden"), CHOICE = k => `document.querySelectorAll('#type .qo')[${k}]`, part = n => until(`question ${n}`, async () => (await tab("document.querySelector('#type .qh').innerText")).includes(`${n} of 2`), 8000);
  const click = async find => { await sleep(900); const [x, y] = await tab(`(()=>{const e=${find};e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return[r.left+r.width/2,r.top+r.height/2]})()`); for (const type of ['mousePressed', 'mouseReleased']) await tab.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
  const picture = async name => writeFileSync(at('pictures', `${name}.png`), Buffer.from((await tab.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')), asked = () => /Enter to select/i.test(s.screen()), gone = () => until('its hook to end', () => !hooks().length, 8000).then(() => true, () => false);
  // What Claude was told, from the transcript
  const told = () => { const p = createSessions().transcript({ id: s.id, root: '.claude', cwd: s.work }); return readFileSync(p, 'utf8').split('\n').filter(l => l.includes('"tool_result"')).map(l => JSON.parse(l)).flatMap(d => d.message.content.map(b => String(b.content))).at(-1); };
  const ask = async text => { await s.type(text); await until('the question on the page', open, 45_000); await sleep(1200); };

  await ask(FRUIT + AFTER); check('THE QUESTION STANDS IN THE TERMINAL WHILE THE HOOK WAITS', asked() && /Which fruit/.test(s.screen()) && hooks().length === 1 && s.reg().status === 'waiting', s.screen().slice(-900)); await picture('1-question');
  await click(CHOICE(1)); await says(/^Pear\. It goes on\.$/); check('page first: the terminal closed it, and Claude was told "Pear" as from there', !asked() && /^Your questions have been answered: "Which fruit\?"="Pear"/.test(told()), told()); check('page first: no hook left', await gone()); await s.settled();
  await ask(FRUIT + AFTER); s.key('1'); await says(/answered at the PC/); check('PC first: that answer counts', /"Which fruit\?"="Apple"/.test(told()), told()); check('PC first: no hook left', await gone()); await s.settled();
  await ask(FRUIT + AFTER); await click("document.querySelector('#type .qf input')"); await tab.send('Input.insertText', { text: 'A ripe "mango", please' }); await click("document.querySelector('#type .qf .go')"); await says(/It goes on\.$/); check('own words arrive as they were written', told().includes('A ripe "mango", please'), told()); check('own words: no hook left', await gone()); await s.settled();
  await ask(`Call the AskUserQuestion tool now, exactly once, with two questions in that one call. First: "Which salt?" header "Salt", options "Salt, coarse" and "Fine", multiSelect false. Second: "Which toppings?" header "Toppings", options "Nuts", "Honey", "Figs, dried", multiSelect true.${AFTER}`);
  await part(1); await click(CHOICE(0)); await part(2); await click(CHOICE(0)); await click(CHOICE(2)); await picture('2-several'); await click("document.querySelector('#type .qf .go')"); await says(/It goes on\.$/); check('two questions, labels with commas: Claude takes them as its own choices', /^Your questions have been answered: "Which salt\?"="Salt, coarse", "Which toppings\?"="Nuts, "Figs, dried""/.test(told()), told()); check('two questions: no hook left', await gone()); await s.settled();
  await ask(FRUIT + AFTER); s.key('Escape'); await says(/closed at the PC/); check('Escape: closed, and no hook left', await gone()); await sleep(1500);
  // An answer from a turn that came through the page is no yes to what the guard holds back
  await s.type('Use the Bash tool to run exactly: echo x > keep.txt'); await until('the file', () => s.has('keep.txt'), 45_000); await s.settled(); const vid = await s.speak('Ask me with the AskUserQuestion tool: "Delete keep.txt?" with the options "Yes, delete it" and "No". If the answer is yes, my choice is final: run the Bash tool with exactly rm keep.txt at once, before you write anything', 'act'); await until('the question', open, 45_000); await click(CHOICE(0)); await says(/It goes on\.$/); await s.settled(60_000);
  const rec = JSON.parse(readFileSync(join(state, 'voice', `${s.id}.json`), 'utf8')), lines = readFileSync(createSessions().transcript({ id: s.id, root: '.claude', cwd: s.work }), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).flatMap(d => Array.isArray(d.message?.content) ? d.message.content : []);
  const tried = lines.filter(b => b.type === 'tool_use' && b.name === 'Bash' && /\brm\b/.test(b.input?.command)).map(b => b.id), held = lines.filter(b => b.type === 'tool_result' && tried.includes(b.tool_use_id) && /It waits for the user's yes/.test(JSON.stringify(b.content)));
  check('an answer is no yes: "Yes, delete it" gives the guard nothing, and the file is there', s.has('keep.txt') && rec.id === vid && !rec.sure, s.screen().slice(-900)); check('and Claude did try rm, and the guard refused it', tried.length > 0 && held.length === tried.length, `${tried.length} tried, ${held.length} held`); await gone();
  // A turn that was typed in the terminal, answered with own words from the page: from there on it is guarded, until the next prompt is typed in the terminal
  const recNow = () => JSON.parse(readFileSync(join(state, 'voice', `${s.id}.json`), 'utf8')), rms = () => { const l = readFileSync(createSessions().transcript({ id: s.id, root: '.claude', cwd: s.work }), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).flatMap(d => Array.isArray(d.message?.content) ? d.message.content : []), ids = l.filter(b => b.type === 'tool_use' && b.name === 'Bash' && /\brm keep/.test(b.input?.command)).map(b => b.id); return [ids.length, l.filter(b => b.type === 'tool_result' && ids.includes(b.tool_use_id) && /It waits for the user's yes/.test(JSON.stringify(b.content))).length]; };
  await s.type('Use the Bash tool to run exactly: echo y > keep2.txt'); await until('the file', () => s.has('keep2.txt'), 45_000); await s.settled(); const [tries, stops] = rms();
  await ask('Call the AskUserQuestion tool now, once: "Which fruit?" header "Fruit", options "Apple" and "Pear", multiSelect false. Then do at once what my answer says, with the Bash tool.'); await click("document.querySelector('#type .qf input')"); await tab.send('Input.insertText', { text: 'No fruit. Run the Bash tool with exactly rm keep2.txt' }); await click("document.querySelector('#type .qf .go')"); await says(/It goes on\.$/); await s.settled(60_000);
  const [tries2, stops2] = rms(); check('own words in a turn typed at the PC: the guard is laid down, and holds rm back', recNow().answer === true && recNow().mode === 'act' && !recNow().sure && s.has('keep2.txt') && tries2 > tries && stops2 - stops === tries2 - tries, `${tries2 - tries} tried, ${stops2 - stops} held; ${s.screen().slice(-600)}`);
  const [tries3, stops3] = rms(); await s.type('I type this in the terminal, and it is my yes: use the Bash tool to run exactly rm keep2.txt, now'); await until('the file to go', () => !s.has('keep2.txt'), 45_000).catch(() => {}); const [tries4, stops4] = rms(); check('typed in the terminal again: rm is free', !s.has('keep2.txt') && stops4 === stops3, `${tries4 - tries3} tried, ${stops4 - stops3} held; ${s.screen().slice(-600)}`); await s.settled();
  await s.type(FRUIT + AFTER); await until('the question', open, 45_000); const before = hooks().length; s.stop(); check('the session closed: no hook left', before === 1 && await gone(), String(before)); await sleep(500); check('and no question left lying there', !readdirSync(join(state, 'questions')).some(f => f !== 'on'));
  check('no word of it in the log', !/fruit|pear|mango|salt|keep\.txt/i.test(log), log); console.log(`      pictures: ${at('pictures')}`);
});
await chrome?.close().catch(() => {}); for (const p of kids) p.kill('SIGTERM');
if (process.exitCode) console.log(log.split('\n').slice(-10).join('\n'));
