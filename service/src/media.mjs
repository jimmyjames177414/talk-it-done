// Pauses whatever plays on Windows, when this PC runs WSL, through service/media/pause.ps1. That program is kept warm only while somebody is listened to.
// It tells how many, never what: neither the log nor anybody else hears a title or the name of a program.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const SHELL = '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', SCRIPT = join(import.meta.dirname, '../media/pause.ps1');
export const PAUSES = existsSync(SHELL);              // on Linux itself nothing here can pause: there a tap ends the listening
const windowsPath = file => new Promise((ok, no) => execFile('wslpath', ['-w', file], { timeout: 1500 }, (err, out) => err ? no(err) : ok(out.trim())));
const real = async () => PAUSES ? [SHELL, '-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', await windowsPath(SCRIPT)] : null;

// command: for the tests, another program in its place. ms: so long may a pause take, with the start of the program
export function createMedia({ command = real, ms = 4000, log = () => {} } = {}) {
  let one = null;
  function start() {
    const me = one = { waiting: [] };
    me.child = Promise.resolve().then(command).then(c => {
      if (!c) throw new Error('no Windows here');
      const p = spawn(c[0], c.slice(1), { cwd: existsSync('/mnt/c') ? '/mnt/c' : '/', stdio: ['pipe', 'pipe', 'ignore'] }); let text = '';
      p.stdin.on('error', () => {}); p.on('error', () => gone(me)); p.on('close', () => gone(me));
      p.stdout.on('data', d => {
        text += d; const lines = text.split(/\r?\n/); text = lines.pop();
        for (const l of lines) { const m = /^paused (\d+) of (\d+)$/.exec(l); if (m) me.waiting.shift()?.({ paused: +m[1], playing: +m[2] }); else if (l === 'failed') me.waiting.shift()?.(null); }
      });
      return p;
    }).catch(() => { gone(me); return null; });
  }
  function gone(me) { if (one === me) one = null; for (const w of me.waiting.splice(0)) w(null); }
  // Its input ends, so it ends by itself, after what it is doing. The kill is for one that hangs
  function end(me, kill) { if (one === me) one = null; me.child.then(p => { if (!p) return; p.stdin.end(); if (kill) p.kill('SIGKILL'); else { const t = setTimeout(() => p.kill('SIGKILL'), ms + 1000); t.unref(); p.once('close', () => clearTimeout(t)); } }); }
  return {
    ready() { if (!one) start(); },
    rest() { if (one) end(one); },
    // -> { paused, playing }, or null when nobody can tell
    pause() {
      if (!one) start();
      const me = one;
      return new Promise(ok => {
        const t = setTimeout(() => { log('Windows did not say in time whether anything plays'); done(null); end(me, true); gone(me); }, ms), done = r => { clearTimeout(t); ok(r); };
        me.waiting.push(done); me.child.then(p => p?.stdin.write('pause\n'));
      });
    },
  };
}
