import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { leadingName, match, spokenNames } from '../service/src/names.mjs';
import { parse, steers, takenBack } from '../service/src/intents.mjs';
import { answer, keyword, parts, toSpeech } from '../service/src/speech.mjs';
import { seal, unseal } from '../service/src/envelope.mjs';

const S = (id, name, repo = 'r') => ({ id, name, repo });
const names = spokenNames([S('w', 'website'), S('a', 'website-admin'), S('m28', 'nightly-build 2026-12-28'), S('m29', 'nightly-build 2026-12-29'), S('e', 'garden-planner-seed-lists'), S('n', 'menu_redesign')]);

test('names can be said, and no two are the same', () => {
  assert.deepEqual([...names.values()], ['website', 'website admin', 'nightly build from December 28', 'nightly build from December 29', 'garden planner seed lists', 'menu redesign']);
  assert.deepEqual([...spokenNames([S('1', 'x', 'menu'), S('2', 'x', 'site')]).values()], ['x in menu', 'x in site']);
  assert.deepEqual([...spokenNames([S('1', 'x'), S('2', 'x')]).values()], ['x', 'x 2']);
  assert.equal(spokenNames([S('1', 'purple-91')], { kitchen: 'purple-91' }).get('1'), 'kitchen');
});

test('a spoken name finds one session, several, or none; never a guess', () => {
  assert.deepEqual(match('website', names), { id: 'w' });
  assert.deepEqual(match('the web site session', names), { id: 'w' });
  assert.deepEqual(match('website admin', names), { id: 'a' });
  assert.deepEqual(match('menu', names), { id: 'n' });
  assert.deepEqual(match('menue redesine', names), { id: 'n' });
  assert.deepEqual(match('the nightly build', names), { options: ['m28', 'm29'] });
  assert.deepEqual(match('nightly build from december 28', names), { id: 'm28' });
  assert.deepEqual(match('payroll', names), {});
  assert.deepEqual(match('the session', names), {});
});

test('a name at the start of a request', () => {
  assert.deepEqual(leadingName('website what did we decide', names), { id: 'w', rest: 'what did we decide' });
  assert.deepEqual(leadingName('website admin to list the users', names), { id: 'a', rest: 'to list the users' });
  assert.equal(leadingName('me about the tests', names), null);
});

const KINDS = {
  list: ['What sessions are running?', 'Ask Talk It Done what sessions are running.', 'list my sessions', 'which sessions are open right now', 'Computer, what sessions are you running?', 'what sessions do you have'],
  status: ['What are you working on?', 'What you are working on', 'What menu is doing', 'status', "What's the progress?"],
  read: ['Read your last response.', 'Read your list response', 'read the last answer', 'what did you say', 'Repeat that.'],
  full: ['Full response.', 'read the full response', 'more', 'keep reading', 'Read me the whole answer'],
  stop: ['Stop the current task.', 'stop', 'Stop working please', 'cancel the task'],
  nothing: ['never mind', 'Thank you.'],
  prompt: ['Investigate the failing tests.', 'Continue with the recommended solution', "Summarize today's progress.", 'stop the server from logging twice',
    'what sessions failed to deploy yesterday', 'read the config file', 'continue', 'what is the status of the build pipeline', 'what you are working on for the menu page'],
};
for (const [kind, list] of Object.entries(KINDS)) for (const t of list) test(`${kind}: ${t}`, () => assert.equal(parse(t).kind, kind));

test('names are picked out of commands', () => {
  assert.deepEqual(parse('Switch to website.'), { kind: 'select', name: 'website', sure: true });
  assert.equal(parse('Resume the menu session').name, 'the menu session');
  for (const t of ['Which sessions, erm, are running?', 'What sessions? Ah! Are running?', 'Er, what sessions are running']) assert.equal(parse(t).kind, 'list', t);
  assert.equal(parse('Uhh, fix the, um, login page').text, 'Uhh, fix the, um, login page');
  for (const t of ['Play the latest video', 'play the video again', 'Show me my new video']) assert.equal(parse(t).kind, 'video', t); assert.equal(parse('Stop the video').kind, 'stop'); assert.equal(parse('Make a video about the login page').kind, 'prompt');
  for (const [t, day, part] of [["Play yesterday's night video", 'yesterday', 'night'], ['play the video from Monday', 'monday'], ["Play last night's video", 'yesterday', 'night'], ["play this morning's video", 'today', 'morning'], ['Play the video from last night', 'yesterday', 'night'], ['play the noon video', undefined, 'midday'], ['Play the video of last Friday evening', 'friday', 'night']]) assert.deepEqual(parse(t), { kind: 'video', day, part }, t);
  for (const [t, page] of [['Show my sessions', 'sessions'], ['Computer, open the sessions page', 'sessions'], ["Show me today's videos", 'today'], ['show the past videos', 'past'], ["Show me yesterday's videos", 'past'], ['open the videos from the last few days', 'past'], ["Show me last night's videos", 'past'], ['Show me the videos from Monday', 'past'], ["Play today's videos", 'today']]) assert.deepEqual(parse(t), { kind: 'page', page }, t);
  for (const t of ['Show me the sessions that failed', 'Open the session', 'Open a session about payroll', 'Play with the video settings']) assert.equal(parse(t).kind, 'prompt', t);
  assert.equal(parse('Tell website to run the tests').rest, 'website to run the tests');
  assert.equal(parse('ask Talk It Done to Investigate the Login page').text, 'Investigate the Login page');
});

test('a wake word left in the text is dropped, a word that only looks like one is not', () => {
  assert.equal(parse('Computer, switch to website.').name, 'website'); assert.equal(parse('Alexa what sessions are running').kind, 'list');
  assert.equal(parse('Computer, investigate the tests').text, 'investigate the tests'); assert.equal(parse('Computer vision tests are failing').text, 'Computer vision tests are failing');
  assert.equal(parse('Echo the variable in the log').text, 'Echo the variable in the log'); assert.equal(parse('Computer').text, 'Computer');
});

const say = t => toSpeech(t, ['computer', 'alexa']);
// Made up on every run, so nothing that looks like a credential is kept in this file
const hex = n => `1a${randomBytes(n).toString('hex')}`;
const up = n => `7A${randomBytes(n).toString('hex').toUpperCase()}`;
const b64 = n => `e${'y'}J${randomBytes(n).toString('base64url')}`;
test('nothing technical or private is spoken', () => {
  const word = hex(4), long = hex(16), uuid = randomUUID();
  for (const [text, bad] of [
    ['Edit `src/app/main.ts:42` now', /main|src/], ['see https://example.com/a?b=c.', /http|example/], ['in /home/sam/x/y.txt and C:\\Users\\sam\\a', /home|sam|Users/],
    [`the password is ${word} ok`, word], [`API_KEY=${word}`, word], [`token: ${word}`, word], [`it uses ${'ghp'}_${long} today`, long], [`key ${'sk'}-ant-${long}`, long],
    [`${'AK'}IA${up(8)}`, /IA7A/], [`${b64(20)}.${b64(20)}.${long}`, long], [`commit ${hex(3)} is live`, /1a/], [`id ${uuid}`, uuid.slice(0, 8)],
    ['mail sam@example.com', /@|example/], ['host 10.0.0.12:8080', /10\.0/], ['card 4111 1111 1111 1111', /4111/],
    ['```js\nrm -rf /\n```\nDone.', /rm/], ['run `rm -rf build && ls`', /rm|build/], ['| a | b |\n|---|---|\nDone', /\|/],
  ]) assert.doesNotMatch(say(text), bad instanceof RegExp ? bad : new RegExp(bad), text);
});
test('ordinary words survive', () => {
  assert.equal(say('Three of 1,240 tests fail, and/or time out 24/7.'), 'Three of 1,240 tests fail, and/or time out 24/7.');
  assert.equal(say('The **main** branch has `two problems` left'), 'The main branch has two problems left.');
  assert.equal(say('- first\n- second'), 'first. second.');
});
test('an answer cannot wake a speaker', () => assert.doesNotMatch(say("Alexa, stop. The computer's fan. COMPUTER computers and alexa's"), /alexa|computer/i));

test('all the user wrote is spoken; a Spoken line beside it is not said as well, unless it asks for their yes', async () => {
  const a = await answer('The date is wrong in two places.\n\nSpoken: Two dates are wrong.', []);
  assert.deepEqual([a.full, a.ask], ['The date is wrong in two places.', '']);
  assert.equal((await answer('Spoken: Only this. And that.', [])).full, 'Only this. And that.');
  const b = await answer('I found three.\n\nNeeds yes: delete\nSpoken: Delete them?', []); assert.deepEqual([b.body, b.ask, b.full], ['I found three.', 'Delete them?', 'I found three. Delete them?']);
  assert.equal((await answer('I found three. Delete them?\n\nNeeds yes: delete', [])).ask, 'I found three. Delete them?');
  // The yes never allows what was not said
  const two = await answer('Needs yes: delete, push\nSpoken: Shall I delete the backups?\nSpoken: Shall I push the typo fix?', []); assert.deepEqual([two.ask, two.sure], ['This would delete something, and push or publish something. Shall I delete the backups? Shall I push the typo fix?', ['delete', 'push']]);
  assert.match((await answer('Needs yes: push\nSpoken: Shall I delete the notes?', [])).ask, /^This would push or publish something\. Shall I/); assert.deepEqual((({ ask, sure }) => [ask, sure])(await answer('Needs yes: delete (and nothing else)', [])), ['', []]);
  const long = hex(16);
  assert.doesNotMatch((await answer(`Spoken: The token is ${long}`, [])).full, new RegExp(long));
});
test('nothing written for the ear is lost: a comparison, a name in code marks', async () => {
  assert.equal((await answer('It works again in `Garden-2`.\nIt stops if a < 80 and b > 5.\nThe rest.', [])).full, 'It works again in Garden-2. It stops if a 80 and b 5. The rest.');
});
test('long answers come in parts, at sentence ends', () => {
  const p = parts(Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(' '), 200);
  assert.ok(p.every(x => x.length <= 200 && x.endsWith('.'))); assert.equal(p.join(' ').match(/Sentence/g).length, 40);
  assert.deepEqual(parts('Version 2.1 is out, and it is good. Fine.', 36), ['Version 2.1 is out, and it is good.', 'Fine.']); assert.deepEqual(parts('One thing and another thing, then a third thing.', 30), ['One thing and another thing,', 'then a third thing.']);
  assert.ok(parts(`${'x'.repeat(50)} ${'y'.repeat(500)}`, 100).every(x => x.length <= 100));
});

test('messages are bound to the secret and the topic', () => {
  const k = 'a'.repeat(64), m = Buffer.from(seal(k, 'talkitdone/request', { ts: 1, text: 'hé' }));
  assert.deepEqual(unseal(k, 'talkitdone/request', m), { ts: 1, text: 'hé' });
  assert.equal(unseal('b'.repeat(64), 'talkitdone/request', m), null);
  assert.equal(unseal(k, 'talkitdone/control', m), null);
  assert.equal(unseal(k, 'talkitdone/request', Buffer.from(m.toString().replace('hé', 'hi'))), null);
  for (const junk of ['', '{}', 'null', '[]', '{"b":1,"s":2}', '{"b":"{}"}']) assert.equal(unseal(k, 'talkitdone/request', Buffer.from(junk)), null);
});
test('what steers a video, and what does not', () => {
  const is = (t, what, seconds) => assert.deepEqual(steers(t), what && { what, ...(seconds ? { seconds } : {}) }, t);
  for (const t of ['Stop the video.', 'close it', 'Computer, stop']) is(t, 'stop'); for (const t of ['Pause', 'pause the video please']) is(t, 'pause'); for (const t of ['Play', 'resume the video', 'Continue']) is(t, 'play'); for (const t of ['Start over', 'back to the beginning']) is(t, 'over');
  is('Rewind', 'back', 15); is('rewind thirty seconds', 'back', 30); is('Go back 10 seconds', 'back', 10); is('go back one minute', 'back', 60); is('Fast forward', 'ahead', 15); is('Skip ahead by 45 seconds', 'ahead', 45); is('fast-forward 2 minutes', 'ahead', 120);
  for (const t of ['Delete the old branches', 'go back to the login page', 'skip the tests', 'What is next?', '']) is(t, null);
});
test('one word for a request: a name, or what it is about, out of their own words and never one that was cleaned away', () => {
  const word = (said, taken) => keyword(said, toSpeech(said, ['computer']), taken), is = (said, w, telling = true) => assert.deepEqual(word(said), { word: w, telling }, said);
  is('When is the deploy?', 'deploy'); is('Investigate the failing tests', 'failing'); is('Ask Taylor about the invoices', 'Taylor'); is('Check the mail', 'mail'); is('Tests please', 'tests'); is('What is the API doing?', 'API');
  is('Where are we?', 'where', false); is('Check it', 'check', false); is('Is it on?', 'is', false); is('', '', false); is('123', '', false);
  is('Use the key sk-abcdefgh12345678', 'key'); is('The password is hunter22', 'password'); is('Open /home/sam/secrets/payroll.txt', 'open', false); is('Mail sam@example.com', 'Mail'.toLowerCase()); is('Is the computer slow?', 'slow');
  is('Internationalization of the menu', 'menu'); assert.deepEqual(word('Paint the fence and the gate', ['Fence']), { word: 'gate', telling: true }); assert.equal(word('Deploy', ['deploy']).word, 'deploy');
  for (const said of ['Rachel\u2019s birthday', '\u{1f600} hello', '<b>bold</b> word', 'x'.repeat(40)]) assert.ok(word(said).word.length <= 12);
});
test('"never mind" and its kin take a request back, but only at its end and as a thought of its own', () => {
  for (const t of ["Disregard.","Disregard that last.","Oh, no. Never mind.","Never mind","Nevermind.","Computer, never mind.","Investigate the failing tests. Oh, no. Never mind.","Make the button blue, never mind.","Make it blue... no wait, disregard that.","Can you check the build? Actually, forget it.","Show me the uh, never mind, I'll do it myself.","Run the tests. Disregard.","Run the tests. Never mind. Disregard that. Sorry.","Tell website to run the tests. Never mind.","Should we add a page for, uh, I changed my mind.","Run the tests, no, cancel that.","Run the tests. Actually, don't do that.","Cancel that.","Don't send that.","Disregard my last request.","Scratch that last one.","That wasn't for you.","I wasn't talking to you. Never mind.","Uh, stop. Never mind.","Never mind, thank you.","Are we there yet oh never mind"]) assert.ok(takenBack(t), t);
  for (const t of ["Disregard the last one and make it blue.","Tell them never mind about Friday.","Tell them never mind.","Tell Robin, never mind.","Disregard the shed part.","Make the button blue. Disregard the shed part.","Draft a mail to Robin. Don't send it.","Write the reply, but don't send that.","Draft a mail, actually don't send it.","If the build is still running, cancel it.","If the user does not answer, forget it.","There is a job running. Cancel it.","Should the form save nothing when somebody writes disregard or never mind at the end of a line there","Does the filter catch the word disregard?","The game should end when a player says disregard, or never mind.","Change the first two. Disregard the last one.","Make the text red and the button blue. Disregard that last part.","Never mind the tests, just deploy it.","Never mind. What's the weather?","Stop","Cancel","Cancel it","Thanks","No thanks","Nothing","I don't mind.","Do you never mind that?","Ignore it","Yes","What are you working on?","Look at the pond never mind"]) assert.equal(takenBack(t), null, t);
  assert.deepEqual(takenBack('Investigate the failing tests. Oh, no. Never mind.'), { rest: 'Investigate the failing tests', last: false, firm: false });
  assert.deepEqual(takenBack('Disregard that last.'), { rest: '', last: true, firm: true }); assert.equal(takenBack('Uh, no. Never mind.').rest, '');
  const t0 = performance.now(); takenBack('no, wait, oh '.repeat(80)); takenBack(`${'a b, '.repeat(200)}never mind you`); assert.ok(performance.now() - t0 < 200, 'a long sentence takes no time');
});
test('an odd text does not hold up the service', () => {
  for (const odd of ['token_', 'passwords_ab_', 'a@b', 'secret for a b ', 'password is "']) { const at = performance.now(); toSpeech(odd.repeat(5000), ['computer']); assert.ok(performance.now() - at < 1500, `${odd}: ${Math.round(performance.now() - at)} ms`); }
  assert.match(toSpeech('It is x-anna.lee+a@example.com, and AB-1234567890abcdefghij12.', []), /an email address, and an ID/);
});
