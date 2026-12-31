// Keeps the sound of what the user says after the wake word, beside the text that was written down, to find out where words get lost.
//   scripts/heard on       for 24 hours, then it is off by itself. Owner-only files on this PC, in no repo and in no backup
//   scripts/heard off      off now, and everything kept is deleted
//   scripts/heard status   on until when, and how many are there
//   scripts/heard sweep    a timer runs it every 5 minutes: it deletes each one before it is 24 hours old, and at the end the folder and itself
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { HOME, script, systemctl, tilde, unitFile, writeAtomic } from './lib.mjs';

const DIR = join(HOME, '.local/share/talk-it-done-heard'), UNTIL = join(DIR, 'until'), DAY = 86_400_000, SOON = 600_000, UNITS = ['talk-it-done-heard.timer', 'talk-it-done-heard.service'];
const until = () => { try { return Number(readFileSync(UNTIL, 'utf8')) * 1000 || 0; } catch { return 0; } };
const kept = () => existsSync(DIR) ? readdirSync(DIR).filter(f => f !== 'until') : [];
const clock = ms => new Date(ms).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' });

function gone() {
  rmSync(DIR, { recursive: true, force: true });
  systemctl('disable', '--now', UNITS[0]); for (const u of UNITS) rmSync(unitFile(u), { force: true }); systemctl('daemon-reload');
}
function on() {
  mkdirSync(DIR, { recursive: true, mode: 0o700 }); chmodSync(DIR, 0o700);
  const text = what => `# Written by ${script('heard')}, which takes it away again\n[Unit]\nDescription=Talk It Done: delete recordings that are a day old\n\n${what}`;
  writeAtomic(unitFile(UNITS[1]), text(`[Service]\nType=oneshot\nExecStart="${process.execPath}" "${import.meta.filename}" sweep\n`), 0o644);
  writeAtomic(unitFile(UNITS[0]), text('[Timer]\nOnCalendar=*:0/5\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n'), 0o644);
  systemctl('daemon-reload'); const t = systemctl('enable', '--now', UNITS[0]);
  if (!t.ok) { gone(); throw new Error(`nothing is recorded, because the timer that deletes would not start: ${t.err}`); }      // first what deletes, then what keeps
  const end = Date.now() + DAY - 1000; writeAtomic(UNTIL, `${Math.floor(end / 1000)}\n`);
  console.log(`On until ${clock(end)}. Kept in ${tilde(DIR)}, each one for less than 24 hours. ${script('heard')} off ends it and deletes them.`);
}
function sweep() {
  for (const f of kept()) { const p = join(DIR, f); if (Date.now() - statSync(p).mtimeMs > DAY - SOON) { rmSync(p, { force: true }); console.log(`deleted ${f}`); } }
  if (until() < Date.now() && !kept().length) { gone(); console.log('the day is over, and nothing is left'); }
}
function status() {
  const n = kept().filter(f => f.endsWith('.wav')).length;
  console.log(`${until() > Date.now() ? `On until ${clock(until())}` : 'Off'}, ${n} kept${n && !systemctl('is-active', UNITS[0]).ok ? `. The timer that deletes them does not run: ${script('heard')} off deletes them now` : ''}.`);
}
const what = { on, off: () => { gone(); console.log('Off, and everything kept is deleted.'); }, status, sweep }[process.argv[2] || 'status'];
try { if (!what) throw new Error('say on, off or status'); what(); } catch (err) { console.error(`Stopped: ${err.message}`); process.exitCode = 1; }
