// What you can set, what it is now, and where. docs/settings.md explains each.
//   scripts/settings                                  shows them
//   scripts/settings --wake-word alexa                the word the Show and the headset tips say. The Echo itself has to listen for the same one
//   scripts/settings --hours 07:00-23:00              when little scenes may come and the voice stays loaded. The hours of Voice itself are in Home Assistant
//   scripts/settings --default-session website        who hears you when you name nobody; "none" takes it away
//   scripts/settings --alias site=menu-redesign       a name to say for a session; "site=" takes it away
//   scripts/settings --scenes off                     no little scenes on the Show; "on" brings them back
import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { ASSISTANTS, chosen } from '../service/src/assistants.mjs';
import { isTime, isWord, settings } from '../service/src/settings.mjs';
import { CONFIG, CONFIG_DIR, HEADSET, HEADSET_UNIT, SCREEN, SCREEN_UNIT, SHOW, SPEECH_UNITS, UNIT, parse, script, systemctl, tilde, unitFile, writeAtomic } from './lib.mjs';
import { join } from 'node:path';

const read = f => existsSync(f) ? parse(readFileSync(f, 'utf8'), f) : null;
const { values: opt } = parseArgs({ options: { 'wake-word': { type: 'string' }, hours: { type: 'string' }, 'default-session': { type: 'string' }, alias: { type: 'string', multiple: true }, scenes: { type: 'string' } } });
function change() {
  const c = read(CONFIG); if (!c) throw new Error(`there is no ${tilde(CONFIG)} yet: run ${script('install')} first`);
  if (opt['wake-word'] !== undefined) { if (!isWord(opt['wake-word'])) throw new Error('--wake-word needs a word, like computer or alexa'); c.wakeWord = opt['wake-word'].toLowerCase().trim(); }
  if (opt.hours !== undefined) { const [from, to] = opt.hours.split('-'); if (!isTime(from) || !isTime(to || '') || from >= to) throw new Error('--hours needs two times of one day, like 07:00-23:00'); c.hours = { from, to }; }
  if (opt['default-session'] !== undefined) { if (['', 'none'].includes(opt['default-session'])) delete c.defaultSession; else c.defaultSession = opt['default-session']; }
  for (const a of opt.alias || []) { const [, say, name] = /^([^=]+)=(.*)$/.exec(a) || []; if (!say) throw new Error('--alias needs what you say and the name of the session, like site=menu-redesign'); c.aliases ??= {}; if (name) c.aliases[say] = name; else delete c.aliases[say]; }
  writeAtomic(CONFIG, `${JSON.stringify(c, null, 2)}\n`);
  if (opt.scenes !== undefined) { const s = read(SCREEN); if (!s) throw new Error(`there is no screen yet: ${script('show')} sets it up, or ${script('screen')} in a browser`); if (!['on', 'off'].includes(opt.scenes)) throw new Error('--scenes is on or off'); writeAtomic(SCREEN, `${JSON.stringify({ ...s, scenes: opt.scenes === 'on' }, null, 2)}\n`); }
  for (const u of [UNIT, SCREEN_UNIT]) if (existsSync(unitFile(u)) && systemctl('is-active', u).ok) systemctl('restart', u);
  console.log('Done.\n');
  if (opt['wake-word'] !== undefined) console.log(`This is the word that stands on the screen. The Echo listens for its own: set the same one there, docs/show.md, "The wake word".\n`);
}
function show() {
  const c = read(CONFIG) || {}, s = settings(c), voice = read(join(CONFIG_DIR, 'voice.json'))?.voice, screen = read(SCREEN), ha = 'Home Assistant, dashboard Talk It Done';
  const rows = [['Wake word', s.wakeWord, 'scripts/settings --wake-word, and on the Echo'], ['Hours of the scenes and the loaded voice', `${s.hours.from} to ${s.hours.to}`, 'scripts/settings --hours'], ['Hours of Voice, its switch, quiet hours', 'on from 07:00 to 23:00 until you change it', ha],
    ['What a spoken prompt may do', 'read only, until you change it', `${ha}, Mode`], ['Session when you name none', c.defaultSession || 'the one you spoke to last', 'scripts/settings --default-session'], ['Your names for sessions', Object.entries(c.aliases || {}).map(([a, b]) => `${a} = ${b}`).join(', ') || 'none', 'scripts/settings --alias'],
    ['Voice', existsSync(unitFile(SPEECH_UNITS[1])) ? voice || 'the first one' : 'not installed', 'scripts/speech --voice'], ['Assistant on the Show', ASSISTANTS.find(a => a.id === chosen())?.name, 'the cog on the Show'], ['Address of the Show', read(SHOW)?.address || 'none', 'scripts/show --address'],
    ['Little scenes on the Show', screen ? screen.scenes === false ? 'off' : 'on' : 'no screen yet', 'scripts/settings --scenes'], ['Headset at this PC', existsSync(unitFile(HEADSET_UNIT)) ? (read(HEADSET)?.headsets || []).join(', ') : 'off', 'scripts/headset --name, --remove']];
  const wide = [0, 1].map(i => Math.max(...rows.map(r => r[i].length)));
  for (const r of rows) console.log(`${r[0].padEnd(wide[0])}  ${r[1].padEnd(wide[1])}  ${r[2]}`);
}
try { if (Object.keys(opt).length) change(); show(); } catch (err) { console.error(`Stopped: ${err.message}`); process.exitCode = 1; }
