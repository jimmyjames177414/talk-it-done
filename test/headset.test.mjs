// The headset as a second microphone (service/headset): its rules and what Home Assistant gets, in the Python of the speech programs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const python = process.env.TALK_IT_DONE_SPEECH_PYTHON || join(homedir(), '.local/share/talk-it-done/speech/venv/bin/python');
test('the headset listens only when it may, and half a request is never sent', { skip: !existsSync(python) && 'the speech programs are not on this PC' }, () => {
  const r = spawnSync(python, ['-B', resolve(import.meta.dirname, 'headset.test.py')], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout.trim().split('\n').at(-1), 'ok');
});
