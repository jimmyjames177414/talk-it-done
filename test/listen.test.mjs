// How long a spoken request may be (ha/custom_components/talk_it_done/listen.py, stt.py), run in Home Assistant's own Python where there is one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const python = process.env.TALK_IT_DONE_HA_PYTHON || join(homedir(), '.local/share/talk-it-done/venv/bin/python');
test('a request ends after its pause, may take 45 seconds, and its words are not lost when the Echo gave up', { skip: !existsSync(python) && 'Home Assistant is not installed on this PC' }, () => {
  const r = spawnSync(python, [resolve(import.meta.dirname, 'listen.test.py')], { encoding: 'utf8' }); assert.equal(r.stdout, 'ok\n', r.stderr);
});
