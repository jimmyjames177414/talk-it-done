// Says what works and what does not, one line per check, with the fix under a FAIL. It only reads. Exit 1 on any FAIL.
//   scripts/doctor                    the checks, then the running sessions
//   scripts/doctor --copy-secret      the secret Home Assistant asks for, on the clipboard
//   scripts/doctor --copy-password    the broker password of the talkitdone login, the same way
//   scripts/doctor --copy-ha-password your own password for Home Assistant, when that runs on this PC
import { existsSync, readFileSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createClaude, tooOld } from '../service/src/claude.mjs';
import { createSessions } from '../service/src/sessions.mjs';
import { createTalking } from '../service/src/talking.mjs';
import { MODES, typingOf } from '../service/src/typing.mjs';
import { reads } from './reads.mjs';
import { CONFIG, HA_LOGIN, HA_UNITS, HEADSET_STATE, HEADSET_UNIT, SCREEN, SCREEN_UNIT, SHOW, SPEECH_UNITS, STATE, UNIT, answersQuestions, browserOf, brokerUrl, checkClaude, checkInbound, checkNode, checkSessions, checkTool, connected, fail, hookProblem, logins, parse, pass, readSettings, script, settingsOf, systemctl, tilde, toClipboard, unitFile, wait } from './lib.mjs';

const JOURNAL = 'journalctl --user -u talk-it-done -n 30 says why', SETUP = `${script('install')} --broker mqtt://<address of Home Assistant>:1883`;
const readJSON = p => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };

function copy(what) {
  const own = what === 'Home Assistant password', file = own ? HA_LOGIN : CONFIG, c = existsSync(file) ? parse(readFileSync(file, 'utf8'), file) : {}, value = own ? c.password : what === 'secret' ? c.secret : c.mqtt?.password;
  if (!value) throw new Error(`there is no ${what} yet: run ${script(own ? 'home-assistant' : 'install')}`);
  const no = toClipboard(value); if (no) throw new Error(`the ${what} was not copied: ${no}. It stands in ${tilde(file)}, which only you can read`);
  console.log(`The ${what} is on the clipboard.`);
}

function configChecks() {
  if (!existsSync(CONFIG)) return { config: null, checks: [fail(`${tilde(CONFIG)} is missing`, script('install'))] };
  let c; try { c = parse(readFileSync(CONFIG, 'utf8'), CONFIG); } catch (err) { return { config: null, checks: [fail(err.message, 'Correct it by hand. It holds the secret, so do not paste it anywhere')] }; }
  const mode = statSync(CONFIG).mode & 0o777, checks = [];
  checks.push(mode & 0o077 ? fail('other users can read config.json', `chmod 600 ${tilde(CONFIG)}`) : pass('config.json is closed to other users'));
  checks.push(/^[0-9a-f]{64}$/.test(c.secret || '') && c.mqtt?.username && c.mqtt?.password ? pass('config.json has the secret and the broker login') : fail('config.json lacks a good secret or the broker login', script('install')));
  let url = null;
  if (!c.mqtt?.url) checks.push(wait('no broker address yet', SETUP));
  else try { url = new URL(brokerUrl(c.mqtt.url)); checks.push(pass(`the broker address is ${c.mqtt.url}`)); } catch { checks.push(fail('the broker address in config.json is not usable', SETUP)); }
  return { config: c, url, checks };
}
function portCheck(what, host, port, fix) {
  return new Promise(resolve => {
    const s = connect({ host, port, timeout: 3000 }), end = r => { s.destroy(); resolve(r); };
    const no = why => end(fail(`nothing answers at ${host} port ${port} (${why})`, fix));
    s.on('connect', () => end(pass(`${what}'s port is open: ${host} port ${port}`))); s.on('timeout', () => no('no answer in 3 seconds')); s.on('error', err => no(err.code || err.message));
  });
}
function brokerCheck(url) {
  if (!url) return wait('the broker: it needs an address first');
  return portCheck('the broker', url.hostname.replace(/^\[|\]$/g, ''), Number(url.port) || { 'mqtt:': 1883, 'mqtts:': 8883, 'ws:': 80, 'wss:': 443 }[url.protocol], 'Is this PC on the home network, and are Home Assistant and its Mosquitto broker running?');
}
async function showCheck() {
  const address = readJSON(SHOW)?.address;
  if (address && connected(address, 16700)) return [pass(`the Show is connected: ${address}`)];
  return address ? [await portCheck('the Show', address, 16700, `Is the Show on? If it has a new address: ${script('show')} --address <the new one>`)] : [];
}

async function browserChecks(b, home) {
  // To talk there, the two programs have to answer, whoever put them on this PC
  const talk = b && typingOf(b, home) ? (await createTalking().ready()) : null, lacks = talk && [!talk.hears && 'speech to text', !talk.speaks && 'the voice'].filter(Boolean), have = SPEECH_UNITS.some(u => existsSync(unitFile(u)));
  return b ? [...(!talk ? [] : [!lacks.length ? pass('you can talk on the page in the browser: speech to text and the voice answer') : (have ? fail : wait)(`you cannot talk on the page in the browser yet, or not hear the answer: ${lacks.join(' and ')} ${lacks.length > 1 ? 'do' : 'does'} not answer`, have ? `journalctl --user -u ${lacks[0] === 'the voice' ? SPEECH_UNITS[1] : SPEECH_UNITS[0]} -n 30 says why` : script('speech'))]), ...(talk && have && SPEECH_UNITS.some(u => existsSync(unitFile(u)) && !readFileSync(unitFile(u), 'utf8').includes('TMPDIR=%t')) ? [wait('each request lies in a file on the disk for a moment: the speech programs were set up by an older version', `${script('speech')}, once more`)] : []), await portCheck('the page in the browser', '127.0.0.1', b.port, `systemctl --user restart ${SCREEN_UNIT}, and journalctl --user -u ${SCREEN_UNIT} -n 30 says why. ${script('screen')} prints its address`)] : [];
}

// No headset, a call or music is no fault: it says why the headset does not listen now
function headsetChecks() {
  if (!existsSync(unitFile(HEADSET_UNIT))) return [];
  if (!systemctl('is-active', HEADSET_UNIT).ok) return [fail(`${HEADSET_UNIT} is not running`, `systemctl --user restart ${HEADSET_UNIT}, and journalctl --user -u ${HEADSET_UNIT} -n 30 says why`)];
  const s = readJSON(HEADSET_STATE);
  const why = !s ? 'it has only just started' : s.call ? `${s.call} uses a microphone, so the headset does not listen` : s.music ? 'music plays in it, so it does not listen' : !s.headset ? 'none is connected in Windows' : !s.homeAssistant ? 'switched off in Home Assistant, or not connected to it' : !s.voice ? 'Voice is off, so it does not listen' : s.mic ? `${s.headset} listens` : `${s.headset} is there, and its microphone does not open`;
  return [pass(`the headset service runs: ${why}`)];
}

function serviceChecks(url, page) {
  const r = systemctl('show', UNIT, '-p', 'LoadState,ActiveState,SubState,NRestarts,ExecMainStatus,ActiveEnterTimestampMonotonic');
  const s = Object.fromEntries(r.out.split('\n').map(l => l.split(/=(.*)/s).slice(0, 2))), restarts = Number(s.NRestarts) || 0;
  const up = Number(process.hrtime.bigint() / 1000n) / 1e6 - Number(s.ActiveEnterTimestampMonotonic) / 1e6;       // both count from boot
  const later = wait('the broker login and Home Assistant: the service has to run first');
  if (!r.ok) return [fail('the systemd user manager does not answer', 'systemctl --user status says why'), later];
  if (s.LoadState !== 'loaded') return [fail('the service is not installed', script('install')), later];
  if (s.SubState === 'auto-restart' || (s.ActiveState === 'active' && restarts && up < 60)) return [fail(`the service keeps restarting, ${restarts} times so far`, JOURNAL), later];
  if (s.ActiveState !== 'active') return [!url && !page ? wait('the service is not started: it needs the broker address') : s.ExecMainStatus === '78' ? fail('the service refused its config', JOURNAL) : fail(`the service is ${s.ActiveState}`, `systemctl --user restart talk-it-done, and ${JOURNAL}`), later];
  const running = pass(`the service is running${restarts ? `, after ${restarts} restarts` : ''}`);

  const st = readJSON(join(STATE, 'status.json')), age = Math.round((Date.now() - st?.at) / 1000);
  if (!(age < 20)) return [running, up < 15 ? wait('the service has only just started: run this again in a moment') : fail(st ? `the service last reported ${age} seconds ago` : 'the service does not report', JOURNAL)];
  if (!url) return [running, wait('no voice yet: there is no broker'), pass(typingOf(page) ? `the page in the browser can be typed on: ${MODES[typingOf(page).mode]}` : 'the page in the browser only shows your sessions: typing is off')];
  if (!st.broker) return [running, fail('the service is not logged in to the broker', `Check the talkitdone login (${script('doctor')} --copy-password) and the broker's access list. ${JOURNAL}`), wait('Home Assistant: the broker login comes first')];
  const before = readJSON(join(STATE, 'state.json'))?.lastControl;      // has it ever been heard? Then its silence is a fault
  return [running, pass('logged in to the broker'), st.homeAssistant ? pass(`Home Assistant is connected: voice is ${st.voice ? 'on' : 'off'}, ${st.mode} mode`)
    : (before ? fail : wait)(`no word from Home Assistant${before ? ` since ${new Date(before).toLocaleString('sv')}` : ' yet'}`, `Is the Talk It Done integration there, with this PC's secret? ${script('doctor')} --copy-secret`), ...(page ? [pass(`typing on the page in the browser is ${typingOf(page, true) ? 'on, in the mode of Home Assistant' : `off: ${script('screen')} --typing on`}`)] : [])];
}

const homeChecks = () => [...HA_UNITS, ...SPEECH_UNITS, SCREEN_UNIT].filter(u => existsSync(unitFile(u))).map(u => systemctl('is-active', u).ok ? pass(`${u} is running`) : fail(`${u} is not running`, `systemctl --user restart ${u}, and journalctl --user -u ${u} -n 30 says why`));

function hookChecks() {
  const without = new Set(), checks = [...new Set(['.claude', ...logins()])].map(l => {
    const more = l.startsWith('.claude-') ? ` --login ${l.slice(8)}` : '';
    let bad; try { bad = hookProblem(readSettings(settingsOf(l))); } catch (err) { bad = existsSync(settingsOf(l)) ? 'cannot be read as Claude Code settings' : 'none'; }
    if (!bad) return answersQuestions(readSettings(settingsOf(l))) ? pass(`~/${l} has the hook, and the one for questions`) : wait(`~/${l} has the hook, and not the one for questions: a session's question can be answered at the PC only`, `${script('install')}${more}`);
    without.add(l);
    if (bad !== 'none') return fail(`~/${l}/settings.json ${bad}`, bad.includes('disableAllHooks') ? 'Take disableAllHooks out of it' : `${script('install')}${more}`);
    return l === '.claude' ? fail('~/.claude has no hook', script('install')) : wait(`~/${l} has no hook, so its sessions are status only`, `If you want to speak to them: ${script('install')}${more}`);
  });
  return { without, checks };
}
function sessionTable(without) {
  // The service makes its folders before it writes its first status, and createClaude would make them here
  if (!existsSync(join(STATE, 'status.json'))) return ['  Not known until the service has run once.'];
  const claude = createClaude({ state: STATE }), { fresh, sessions } = claude.sessions();
  if (!fresh) return ['  Not known: there is no list of sessions.'];
  const wide = Math.max(...sessions.map(s => s.name.length));
  const live = createSessions(), old = s => tooOld(live.entry(s)?.version);
  return sessions.length ? sessions.map(s => `  ${s.name.padEnd(wide)}  ${old(s) ? `status only: it runs an older Claude Code (${live.entry(s).version}). Restart it` : claude.guarded(s) ? 'voice, its guard is checked in' : without.has(s.root) ? `status only: ~/${s.root} has no working hook` : 'status only until you type in it, or restart it'}`) : ['  None is open. Start claude in a terminal, and run this again.'];
}

async function main() {
  const { values: opt } = parseArgs({ options: { 'copy-secret': { type: 'boolean' }, 'copy-password': { type: 'boolean' }, 'copy-ha-password': { type: 'boolean' } } });
  const asked = Object.entries({ 'copy-secret': 'secret', 'copy-password': 'password', 'copy-ha-password': 'Home Assistant password' }).filter(([k]) => opt[k]).map(([, v]) => v);
  if (asked.length > 1) throw new Error('the clipboard holds one thing: copy them one at a time');
  if (asked.length) return copy(asked[0]);

  const { url, checks } = configChecks(), hooks = hookChecks(), page = readJSON(SCREEN)?.browser, [broker, show, browser] = await Promise.all([brokerCheck(url), showCheck(), browserChecks(page, !!url)]);
  const all = [checkNode(), checkClaude(), checkTool('python3'), checkTool('tmux'), ...checks, ...homeChecks(), ...show, ...browser, ...headsetChecks(), broker, ...serviceChecks(url, page), ...checkSessions(createSessions()), ...hooks.checks, ...logins().map(checkInbound).filter(Boolean)];
  for (const c of all) console.log(`${c.state}  ${c.text}${c.fix ? `\n      ${c.fix}` : ''}`);
  const looks = page && !url && !existsSync(SHOW), lacks = r => !r.needed ? 'not set' : looks && r.voice && !(r.typing && typingOf(page)) ? 'not set up, needed for voice' : 'MISSING';      // looks: only the page in the browser is wanted so far
  console.log(`\nWhat it reads (docs/what-it-needs.md)\n${reads().map(r => `  ${r.there === true ? 'there  ' : lacks(r)}  ${r.data}: ${r.there === true ? r.says : r.without}`).join('\n')}`);
  console.log(`\nRunning sessions\n${sessionTable(hooks.without).join('\n')}`);
  const bad = all.filter(c => c.state === 'FAIL').length, open = all.filter(c => c.state === 'WAIT').length;
  console.log(`\n${bad ? `${bad} to fix` : 'Nothing to fix'}${open ? `, ${open} waiting for a step you have not done yet` : ''}.`);
  if (bad) process.exitCode = 1;
}
main().catch(err => { console.error(`Stopped: ${err.message}`); process.exitCode = 1; });
