// Takes Talk It Done off this PC. Your sessions and every other hook stay as they are. Safe to run again.
//   scripts/uninstall [--purge] [--force]     --purge also deletes the secret, the broker password and the login of the Home Assistant on this PC
//   A session still on a spoken prompt would lose its guard in the middle, so that stops it; --force goes on anyway.
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { parseArgs } from 'node:util';
import { BACKUP, CONFIG_DIR, HA_UNITS, HEADSET, HEADSET_UNIT, SCREEN_UNIT, SHOW, SPEECH_UNITS, STATE, UNIT, UNIT_FILE, backups, browserOf, dropBrowser, editSettings, hasHook, logins, mentions, others, settingsOf, systemctl, tilde, unitFile, withoutHook } from './lib.mjs';

let steps = 0;
const done = text => { steps++; console.log(`Done: ${text}`); };
const problem = text => { console.error(`Problem: ${text}`); process.exitCode = 1; };

// Sessions that are running and whose last prompt came from voice
function onVoice() {
  const read = (...p) => { try { return JSON.parse(readFileSync(join(STATE, ...p), 'utf8')); } catch { return null; } };
  const files = existsSync(join(STATE, 'voice')) ? readdirSync(join(STATE, 'voice')).filter(n => n.endsWith('.json')) : [];
  return files.filter(n => { const rec = read('voice', n), pid = read('checkin', n)?.pid; return pid && existsSync(`/proc/${pid}`) && read('released', n)?.id !== rec?.id; }).map(n => n.slice(0, 8));
}

function main() {
  const { values: opt } = parseArgs({ options: { purge: { type: 'boolean', default: false }, force: { type: 'boolean', default: false } } });
  // They take themselves out of Home Assistant, with the login that --purge deletes
  const first = [...(existsSync(HEADSET) || existsSync(unitFile(HEADSET_UNIT)) ? ['headset'] : []), ...(existsSync(SHOW) || existsSync(unitFile(SCREEN_UNIT)) && !browserOf() ? ['show'] : []), ...(SPEECH_UNITS.some(u => existsSync(unitFile(u))) ? ['speech'] : []), ...(opt.purge && HA_UNITS.some(u => existsSync(unitFile(u))) ? ['home-assistant'] : [])].map(n => `scripts/${n} --remove`);
  if (opt.purge && first.length) throw new Error(`nothing was removed: run ${first.join(', then ')}, and then this again`);
  const guarded = opt.force ? [] : onVoice();
  if (guarded.length) throw new Error(`nothing was removed: ${guarded.length === 1 ? 'a session is' : `${guarded.length} sessions are`} still guarded after a spoken prompt (${guarded.join(', ')}). Type something in each, or close it, and run this again. --force removes the guard anyway`);

  if (dropBrowser()) done('took the page in the browser away, with its key');
  // The service first, so no spoken prompt can arrive once the guard is gone
  if (existsSync(UNIT_FILE)) {
    const off = systemctl('disable', '--now', UNIT);
    rmSync(UNIT_FILE); systemctl('daemon-reload'); systemctl('reset-failed', UNIT);
    if (off.ok) done('stopped and removed the service'); else problem(`the service file is gone, but systemctl said: ${off.err}`);
  }

  for (const l of logins()) {
    const file = settingsOf(l);
    if (!mentions(readFileSync(file, 'utf8'))) continue;
    try {
      const changed = editSettings(l, text => {
        const clean = withoutHook(text);
        // The file as it was before, to the byte, when nothing else changed since; no file at all if install made it
        return backups(l).find(b => !hasHook(b) && others(b) === others(clean)) ?? (others(clean) === '{}' ? null : clean);
      });
      if (changed) done(`took the hook out of ${tilde(file)}, after a backup`);
    } catch (err) { problem(`${err.message}. Take the voice-hook.mjs and question-hook.mjs entries out by hand`); }
  }

  const left = existsSync(STATE) ? readdirSync(STATE).filter(n => join(STATE, n) !== BACKUP) : [];
  for (const n of left) rmSync(join(STATE, n), { recursive: true, force: true });
  if (left.length) done(`emptied ${tilde(STATE)}, except the settings backups in ${tilde(BACKUP)}`);
  if (opt.purge && existsSync(CONFIG_DIR)) { rmSync(CONFIG_DIR, { recursive: true }); done(`deleted ${tilde(CONFIG_DIR)}, with the secret, the broker password and the login of the Home Assistant on this PC`); }
  else if (existsSync(CONFIG_DIR)) console.log(`Kept: ${tilde(CONFIG_DIR)}, with the secret and the broker password. --purge deletes it.`);
  const ROOT = join(homedir(), '.local/share/talk-it-done');
  if (existsSync(ROOT)) console.log(`Kept: ${tilde(ROOT)}: programs, voices, videos, films${existsSync(join(ROOT, 'home-assistant')) ? `, and a Home Assistant with what you entered there${opt.purge ? '. This PC no longer has its login, so a new install cannot use it' : ''}` : ''}. To delete all of it: rm -r ${tilde(ROOT)}`);
  if (!steps) console.log('There was nothing left to remove on this PC.');

  if (first.length) console.log(`The parts that hear and speak, or those for an Echo or a headset, are still there. ${first.join(', then ')} takes them out${HA_UNITS.some(u => existsSync(unitFile(u))) ? '. Do that before the next line' : ''}.`);
  if (HA_UNITS.some(u => existsSync(unitFile(u)))) console.log('Home Assistant still runs on this PC. scripts/home-assistant --remove stops it.');
  if (!existsSync(join(ROOT, 'home-assistant'))) console.log(`
In Home Assistant, remove these by hand:
  1. The Talk It Done integration: Settings, Devices & services, Talk It Done, Delete
  2. The folder custom_components/talk_it_done in its config folder, then restart Home Assistant
  3. The broker login talkitdone, and its lines in the broker's access list
  4. The Talk It Done dashboard
  5. The Assist pipeline that uses Talk It Done: Settings, Voice assistants`);
}
try { main(); } catch (err) { problem(err.message); }
