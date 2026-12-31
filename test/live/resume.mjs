// Reopening a past session (claude --resume in tmux): same conversation, normal permission mode.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createClaude } from '../../service/src/claude.mjs';
import { match, spokenNames } from '../../service/src/names.mjs';
import { ROOT, check, start, until } from './harness.mjs';
const s = await start('garden', { hooks: false });
try {
  await s.type('Remember the word tangerine. Reply OK.'); await s.settled(); const old = s.reg(); s.stop(); await until('the session to close', () => !readableProc(old.pid));
  const claude = createClaude({ state: mkdtempSync(join(ROOT, 'state-')) }), past = claude.past(new Set()), m = match(`talk probe garden ${s.name.split('-').at(-1)}`, spokenNames(past));
  check('the closed session is found by its spoken name', m.id === s.id, JSON.stringify(m));
  const t = Date.now(); check(`it is opened (${await claude.resume(past.find(p => p.id === s.id)) ? 'yes' : 'no'}, ${Date.now() - t} ms)`, true);
  const now = await until('the session to be back', () => { const r = s.reg(); return r && r.pid !== old.pid && r.status && r; }, 30_000); check('same session ID, new process', now.sessionId === s.id && now.pid !== old.pid);
  const args = readFileSync(`/proc/${now.pid}/cmdline`, 'utf8').split('\0'); check('in normal permission mode', args[args.indexOf('--permission-mode') + 1] === 'default', args.join(' '));
  const env = Object.fromEntries(readFileSync(`/proc/${now.pid}/environ`, 'utf8').split('\0').map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])), sock = env.TMUX.split(',')[0], screen = execFileSync('tmux', ['-S', sock, 'capture-pane', '-p', '-t', env.TMUX_PANE], { encoding: 'utf8' });
  check('its screen shows the old conversation and no bypass', /tangerine/.test(screen) && !/bypass permissions on/.test(screen), screen);
  execFileSync('tmux', ['-S', sock, 'kill-pane', '-t', env.TMUX_PANE]); check('closed again', await until('it to close', () => !readableProc(now.pid)));
} catch (e) { check(e.message, false); } finally { s.stop(); }
function readableProc(pid) { try { readFileSync(`/proc/${pid}/stat`); return true; } catch { return false; } }
