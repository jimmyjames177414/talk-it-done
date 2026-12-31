// The real service, a throwaway broker and two real throwaway Claude sessions. This script plays Home Assistant.
// node test/live/service.mjs   (about a minute)
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import mqtt from '../../service/node_modules/mqtt/build/index.js';
import { seal, unseal } from '../../service/src/envelope.mjs';
import { ROOT, check, rig, sleep, start, until } from './harness.mjs';

const state = mkdtempSync(join(ROOT, 'state-'));
const [website, menu] = await Promise.all([start('web', { state }), start('menu', { state })]);
const r = await rig({ website, menu }, state);
const got = [];
let ha, n = 0, on = true, mode = 'supervised';
const connect = () => { ha = mqtt.connect(`mqtt://127.0.0.1:${r.port}`, { username: 'homeassistant', password: r.pass.homeassistant, reconnectPeriod: 500 }); ha.on('error', () => {}); ha.on('connect', () => ha.subscribe('talkitdone/#')); ha.on('message', (topic, p) => { if (topic === 'talkitdone/online') { got.push({ topic, value: String(p) }); if (String(p) === 'online') beat(); return; } const b = unseal(r.secret, topic, p); if (b && !/request|control/.test(topic)) got.push({ topic: topic.slice('talkitdone/'.length), ...b }); }); };
const put = (topic, body, secret = r.secret) => ha.publish(topic, seal(secret, topic, { ts: Date.now(), ...body }), { qos: 1 });
const beat = () => put('talkitdone/control', { enabled: on, mode, notify: 'all', quietFrom: null, quietTo: null, everySession: false });
connect(); const heart = setInterval(beat, 5000);
async function ask(text, more = {}) { const id = more.id || `live-request-${++n}`, t = Date.now(); put('talkitdone/request', { id, text, origin: { key: 'assist_satellite.kitchen' }, ...more }); const a = await until(`a reply to "${text}"`, () => got.find(m => m.topic === 'reply' && m.id === id), 12_000); a.ms = Date.now() - t; a.request = id; return a; }
const answerTo = (a, kind = 'finished', ms = 45_000) => until(`the ${kind} announcement`, () => got.find(m => m.topic === 'announce' && m.kind === kind && (!a || m.request === a.request)), ms);
try {
  await until('the service to come up', () => got.some(m => m.value === 'online')); await sleep(400);
  const list = await ask('What sessions are running?'); check(`lists both sessions (${list.ms} ms)`, /website is/i.test(list.speech) && /menu is/i.test(list.speech), list.speech);
  check('a name that does not exist sends nothing', /no session called payroll/.test((await ask('Switch to payroll')).speech));
  await ask('Switch to website.');
  const one = await ask('What is the secret word in the notes file?'), a1 = await answerTo(one);
  check(`a prompt goes in and the right answer comes back (acknowledged in ${one.ms} ms)`, one.speech === 'Sent to website.' && /marmalade/i.test(a1.speech), `${one.speech} / ${a1.speech}`);
  check('the answer names the Echo that asked', a1.origin.key === 'assist_satellite.kitchen');
  // two sessions at once
  const w2 = await ask('In one word, what did I just ask you to find? Answer from memory.'), m1 = await ask('Tell menu to say the word pineapple');
  const [aw, am] = await Promise.all([answerTo(w2), answerTo(m1)]);
  check('the same conversation carries on', /word|marmalade/i.test(aw.speech), aw.speech); check('each session answers for itself', /^(Menu\.|About the \w+ question:).*pineapple/i.test(am.speech) && !/pineapple/i.test(aw.speech), `${am.speech} / ${aw.speech}`);
  // refusals
  const before = got.length; put('talkitdone/request', { id: one.request, text: 'Say repeated', origin: { key: 'x' } }); put('talkitdone/request', { id: 'forged-request', text: 'Say forged', origin: { key: 'x' } }, 'f'.repeat(64)); ha.publish('talkitdone/request', 'not json');
  await sleep(1500); check('repeated, forged and broken requests get no answer', !got.slice(before).some(m => m.topic === 'reply'));
  check('an old request is refused', /too old/.test((await ask('Say late', { ts: Date.now() - 30_000 })).speech));
  // supervised edit
  await ask('Switch to website'); const edit = await ask('Use the Write tool to create a file called voice.txt containing hello'), w = await answerTo(edit, 'waiting');
  check('an edit waits at the PC and the Echo says so', /waiting for you at the PC\. It wants to write a file/.test(w.speech) && !website.has('voice.txt'), w.speech);
  check('saying yes does not approve it', /can't answer that by voice/.test((await ask('Yes, approve it')).speech) && !website.has('voice.txt'));
  const shot = got.length; website.key('Enter'); await until('the edit', () => website.has('voice.txt')); await until('the answer', () => got.slice(shot).some(m => m.kind === 'finished')); check('a yes at the PC finishes it', true);
  // stop, and the broker going away while Claude works
  await ask('Switch to menu'); const essay = await ask('Write a two thousand word story about a lighthouse, straight away, no tools'); await sleep(3500); const stop = await ask('Stop the current task');
  check('stop interrupts a running task', stop.speech === 'Stopped menu.' && menu.idle(), `${essay.speech} / ${stop.speech}`);
  const late = await ask('Say the word walrus'); await r.brokerDown(); await sleep(6000); const mark = got.length; await r.brokerUp(); await answerTo(late, 'finished', 25_000);
  check('an answer that was ready while the broker was down arrives after it is back', /walrus/i.test(got.slice(mark).find(m => m.kind === 'finished')?.speech || ''));
  // a helper of its own still at work: Claude Code calls the session busy until that one is done
  mode = 'act'; beat(); await ask('Switch to website');
  const helped = await ask('Use the Agent tool, in the background, to start one helper that runs the shell command sleep 40 in the foreground and then says done. Do not wait for it: as soon as it is started, end your turn with the one line: The kangaroo is on its way');
  const ah = await answerTo(helped), reg = website.reg()?.status; check('the answer is spoken while a helper still works in the background', /kangaroo/i.test(ah.speech) && reg === 'busy', `registry ${reg}, ${ah.speech}`);
  const next = await ask('Say the word flamingo'); check('and the session takes the next prompt meanwhile', next.speech === 'Sent to website.' && /flamingo/i.test((await answerTo(next)).speech), next.speech);
  // off
  on = false; beat(); await sleep(300); check('switched off: refused', /switched off/.test((await ask('What sessions are running?')).speech));
  check('the journal holds no prompt or answer', !/marmalade|pineapple|walrus|lighthouse|secret word/i.test(r.journal()), r.journal());
} catch (err) { check(err.message, false, `${got.slice(-4).map(m => JSON.stringify(m)).join('\n      ')}\n      ${r.journal().split('\n').slice(-8).join('\n      ')}`); }
finally { clearInterval(heart); website.stop(); menu.stop(); await r.stop(); ha.end(true); }
