// The hours voice is on (ha/custom_components/talk_it_done/desk.py), run in Home Assistant's own Python where there is one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const python = process.env.TALK_IT_DONE_HA_PYTHON || join(homedir(), '.local/share/talk-it-done/venv/bin/python');
test('voice goes on and off by the clock, and off by hand stays off until the next morning', { skip: !existsSync(python) && 'Home Assistant is not installed on this PC' }, () => {
  const r = spawnSync(python, [resolve(import.meta.dirname, 'clock.test.py')], { encoding: 'utf8' }); assert.equal(r.stdout, 'ok\n', r.stderr);
});
