// The recordings of what the user says after the wake word: hear.py keeps them only while they are switched on; scripts/heard switches, and deletes. A scratch home and a stand-in for systemctl.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const SRC = resolve(import.meta.dirname, '..'), ROOT = mkdtempSync(join(tmpdir(), 'desk-heard-')); after(() => rmSync(ROOT, { recursive: true, force: true }));
test('hear.py keeps the sound only while it is switched on, and never for more than a day', () => {
  const r = spawnSync('python3', [join(import.meta.dirname, 'hear.test.py'), join(SRC, 'service/speech')], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } }); assert.equal(r.stdout, 'ok\n', r.stderr);
});
let n = 0;
function box() {
  const home = join(ROOT, `home${++n}`), bin = join(home, 'bin'), dir = join(home, '.local/share/talk-it-done-heard'), units = join(home, '.config/systemd/user'); mkdirSync(bin, { recursive: true }); mkdirSync(units, { recursive: true });
  writeFileSync(join(bin, 'systemctl'), '#!/bin/bash\necho "$*" >> "$HOME/log"\n[[ "$*" == *enable* && -e "$HOME/broken" ]] && { echo no >&2; exit 1; }\nexit 0\n'); chmodSync(join(bin, 'systemctl'), 0o755);
  const run = (...a) => { const r = spawnSync(join(SRC, 'scripts/heard'), a, { encoding: 'utf8', env: { HOME: home, PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin` } }); return { code: r.status, text: r.stdout + r.stderr }; };
  const put = (name, hours) => { const p = join(dir, name), t = Date.now() / 1000 - hours * 3600; writeFileSync(p, 'x'); utimesSync(p, t, t); };
  return { home, dir, run, put, units: () => readdirSync(units), files: () => existsSync(dir) ? readdirSync(dir).sort() : null, until: () => Number(readFileSync(join(dir, 'until'), 'utf8')), end: t => writeFileSync(join(dir, 'until'), `${t}`) };
}
test('heard on: one day, closed to other users, and the timer that deletes comes first', () => {
  const b = box(), r = b.run('on'); assert.equal(r.code, 0, r.text); assert.match(r.text, /^On until \w+day/);
  assert.equal(statSync(b.dir).mode & 0o777, 0o700); assert.ok(Math.abs(b.until() - Date.now() / 1000 - 86400) < 5 && b.until() * 1000 < Date.now() + 86_400_000);
  assert.deepEqual(b.units(), ['talk-it-done-heard.service', 'talk-it-done-heard.timer']); assert.match(readFileSync(join(b.home, 'log'), 'utf8'), /enable --now talk-it-done-heard\.timer/);
  assert.match(b.run('status').text, /^On until .*, 0 kept\.$/m);
  const c = box(); writeFileSync(join(c.home, 'broken'), ''); const q = c.run('on'); assert.equal(q.code, 1); assert.match(q.text, /nothing is recorded/); assert.equal(c.files(), null); assert.deepEqual(c.units(), []);
});
test('heard sweep: deletes each one before it is a day old, and at the end the folder and its own timer', () => {
  const b = box(); b.run('on'); b.put('old.wav', 23.9); b.put('old.json', 23.9); b.put('new.wav', 23.5);
  b.run('sweep'); assert.deepEqual(b.files(), ['new.wav', 'until']);
  b.end(1); b.run('sweep'); assert.deepEqual(b.files(), ['new.wav', 'until'], 'switched off by the clock, the last ones still have their time'); assert.match(b.run('status').text, /^Off, 1 kept/);
  b.put('new.wav', 24); b.run('sweep'); assert.equal(b.files(), null); assert.deepEqual(b.units(), []);
});
test('heard off: all of it goes at once', () => { const b = box(); b.run('on'); b.put('new.wav', 0); assert.equal(b.run('off').code, 0); assert.equal(b.files(), null); assert.deepEqual(b.units(), []); assert.match(b.run().text, /^Off, 0 kept\.$/m); });
