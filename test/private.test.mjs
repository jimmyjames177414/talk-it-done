// Fails when a private word gets into this repo. The words are the maintainer's own and stand in a file outside it, one regular expression a line:
// TALK_IT_DONE_PRIVATE_WORDS, else ~/.config/talk-it-done/private-words.txt. Without that file there is nothing to look for, and it is skipped.
// A line that begins with ! is a phrase that may stand here although a word of it is private, such as the name of the author: exactly so, and only in the files named after a |. "author" there: the author of a commit, name <address>
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const REPO = resolve(import.meta.dirname, '..'), WORDS = process.env.TALK_IT_DONE_PRIVATE_WORDS || join(homedir(), '.config/talk-it-done/private-words.txt');
const files = () => spawnSync('git', ['-C', REPO, 'ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout.split('\n').filter(f => f && existsSync(join(REPO, f)) && statSync(join(REPO, f)).isFile());
// A picture or a recording has no words in it, only its name has
const text = f => { const b = readFileSync(join(REPO, f)); return b.includes(0) ? '' : b.toString('utf8'); };
const lines = file => readFileSync(file, 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('#')), read = file => lines(file).filter(l => !l.startsWith('!')).map(l => new RegExp(l, 'i'));
const may = file => lines(file).filter(l => l.startsWith('!')).map(l => { const [phrase, where = ''] = l.slice(1).split('|'); return { phrase: phrase.trim(), where: where.split(',').map(f => f.trim()).filter(Boolean) }; });
const without = (allowed, name, text) => allowed.reduce((t, a) => a.where.includes(name) ? t.replaceAll(a.phrase, '') : t, text);
// Where a word stands, never the word: this output may be public
const found = (words, name, text) => words.flatMap((re, i) => re.test(name) ? [`${name}: its name, word ${i + 1}`] : text.split('\n').flatMap((l, n) => re.test(l) ? [`${name}:${n + 1}, word ${i + 1}`] : []));

test('the search itself finds a word, in a text and in a name', () => {
  assert.deepEqual(found([/zebra/i], 'a.txt', 'one\nmy Zebra'), ['a.txt:2, word 1']); assert.equal(found([/zebra/i], 'zebra.txt', '').length, 1); assert.deepEqual(found([/zebra/i], 'a.txt', 'one'), []);
  const ok = [{ phrase: 'Ann Zebra', where: ['a.txt'] }]; assert.equal(without(ok, 'a.txt', 'by Ann Zebra, zebra'), 'by , zebra'); assert.equal(without(ok, 'b.txt', 'Ann Zebra'), 'Ann Zebra');
});
test('no private word stands in a file of this repo', { skip: !existsSync(WORDS) && 'no list of private words here' }, () => {
  const words = read(WORDS), all = files(); assert.ok(words.length > 3 && all.length > 50);
  assert.deepEqual(all.flatMap(f => found(words, f, without(may(WORDS), f, text(f)))), []);
});
test('no private word stands in the history either: messages, authors, and every file there ever was', { skip: !existsSync(WORDS) && 'no list of private words here', timeout: 120_000 }, () => {
  const log = spawnSync('git', ['-C', REPO, 'log', '--all', '-p', '--format=%n@author %an <%ae>%n@author %cn <%ce>%n%B', '--', '.', ':!service/src/show/line.html'], { encoding: 'latin1', maxBuffer: 1 << 28 }).stdout.split('\n').filter(l => !may(WORDS).some(a => a.where.includes('author') && l === `@author ${a.phrase}`)).join('\n'), words = read(WORDS);
  // piece by piece, each with the file it belongs to
  const pieces = log.split(/^diff --git a\//m).map(p => without(may(WORDS), p.slice(0, p.indexOf(' b/')), p));
  assert.deepEqual(words.flatMap((re, i) => pieces.some(p => re.test(p)) ? [`word ${i + 1}`] : []), []);
});
