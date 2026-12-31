// Pausing what plays on Windows (service/src/media.mjs), with a pretend program in the place of PowerShell.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMedia } from '../service/src/media.mjs';

const ROOT = mkdtempSync(join(tmpdir(), 'desk-media-')), wait = ms => new Promise(r => setTimeout(r, ms)); let n = 0; after(() => rmSync(ROOT, { recursive: true, force: true }));
const until = async ok => { for (let i = 0; i < 400 && !ok(); i++) await wait(20); return ok(); };
function setup(answers, ms = 8000) {
  const file = join(ROOT, `${++n}`), logs = [], did = () => existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n') : [];
  return { did, logs, media: createMedia({ ms, log: m => logs.push(m), command: () => answers && [process.execPath, join(import.meta.dirname, 'pretend_pause.mjs'), file, ...answers] }) };
}
test('it is warm while somebody is listened to, says how many were paused, and ends afterwards', async () => {
  const s = setup(['paused 2 of 2', 'paused 0 of 0']); s.media.ready(); s.media.ready(); assert.ok(await until(() => s.did().length));
  assert.deepEqual(await s.media.pause(), { paused: 2, playing: 2 }); assert.deepEqual(await s.media.pause(), { paused: 0, playing: 0 });
  s.media.rest(); s.media.rest(); assert.ok(await until(() => s.did().includes('ended'))); assert.deepEqual(s.did(), ['began', 'pause', 'pause', 'ended']);
});
test('a tap before it is ready is not lost, nor one whose request ends meanwhile', async () => {
  const s = setup(['slow', 'paused 1 of 1']), p = s.media.pause(); s.media.rest(); assert.deepEqual(await p, { paused: 1, playing: 1 }); assert.ok(await until(() => s.did().includes('ended')));
});
test('nobody can tell: a failure, a program that hangs, one that is not there, and no Windows', async () => {
  const f = setup(['failed']); assert.equal(await f.media.pause(), null); f.media.rest(); assert.equal(await setup(null).media.pause(), null);
  assert.equal(await createMedia({ command: () => ['/nowhere/powershell.exe'] }).pause(), null);
  const s = setup(['hang', 'hang'], 1500), t = Date.now(); assert.equal(await s.media.pause(), null); assert.ok(Date.now() - t < 6000); assert.equal(s.logs.length, 1);
});
test('the Windows program only pauses, and reads neither a title nor the name of a program', () => {
  const code = readFileSync(join(import.meta.dirname, '../service/media/pause.ps1'), 'utf8').replace(/#.*$/gm, '');
  assert.match(code, /TryPauseAsync/); assert.doesNotMatch(code, /TryPlay|Toggle|TryStop|TrySkip|MediaProperties|SourceApp|Title/i);
});
