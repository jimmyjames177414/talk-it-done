// Connects an Echo Show that runs echo-dot-assist in Wyoming mode, after you unlocked it. This PC opens every connection to the
// Show; nothing on this PC is opened to the network. Safe to run again, and again with a new address.
//   scripts/show --address 192.0.2.20    its voice; and its screen once Kiosk Satellite is on it
//   scripts/show --remove                forgets it, and gives the spare speaker back
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { SHOWN, page } from '../service/src/screen.mjs';
import { signIn, signInOr, until } from './ha.mjs';
import { HEADSET, SCREEN, SCREEN_UNIT, SHOW, SPEECH_UNITS, browserOf, connected, parse, portOpen, screenUnit, script, systemctl, tilde, unitFile, writeAtomic } from './lib.mjs';

const VOICE = 16700, KIOSK = 2324, SPEAKER = 'select.talk_it_done_spare_speaker';
const HOMENET = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;     // 127 is a pretend Show, for a test
const done = text => console.log(`Done: ${text}`);
const read = file => existsSync(file) ? parse(readFileSync(file, 'utf8'), file) : null;
const save = (file, d) => writeAtomic(file, `${JSON.stringify(d, null, 2)}\n`);
const satellite = async ha => (await ha.ws({ type: 'config/entity_registry/list' })).find(e => e.platform === 'wyoming' && e.entity_id.startsWith('assist_satellite.') && e.entity_id !== read(HEADSET)?.entity);
const speakOn = (ha, option) => ha.call('select', 'select_option', { entity_id: SPEAKER, option });

async function voice(address) {
  if (!SPEECH_UNITS.every(u => existsSync(unitFile(u)))) throw new Error(`the speech programs are not on this PC yet: run ${script('speech')} first`);
  if (!connected(address, VOICE) && !await portOpen(address, VOICE)) throw new Error(`nothing answers at ${address} port ${VOICE}. Is the Show on, is that its address, is echo-dot-assist in Wyoming mode, and is no other computer connected to it?`);
  const ha = await signIn();
  try {
    const was = read(SHOW), known = await satellite(ha);
    if (!known || was?.address !== address) { await ha.add('wyoming', { host: address, port: VOICE }, known?.config_entry_id); done(`Home Assistant uses the Show at ${address}`); }
    const show = await until('the Show in Home Assistant', async () => { const e = await satellite(ha), s = e && await ha.state(e.entity_id); return s && s.state !== 'unavailable' && e.entity_id; });
    const now = (await ha.state(SPEAKER))?.state, before = now === show ? was?.speakerBefore : now;
    save(SHOW, { address, speakerBefore: before });
    if (now !== show) {
      await speakOn(ha, show); done('the Show now says what no Echo asked for');
      if (before?.startsWith('notify.')) console.log('      The Alexa list listens to the speaker chosen here, so it rests now. --remove brings it back.');
    }
    await ha.call('button', 'press', { entity_id: 'button.talk_it_done_test_speaker' }); done('it should have said: "Talk It Done can speak here"');
  } finally { await ha.out(); }
}

// Everything it could listen, watch or report with stays off, its own checks for news too. echo-dot-assist does the listening.
const OFF = ['voice.enabled', 'camera.enabled', 'intercom.enabled', 'location.enabled', 'esphome.enabled', 'screensaver.enabled', 'remote.fleet_discovery', 'update.check_on_start', 'analytics.basic', 'analytics.usage', 'analytics.diagnostics'];

async function screen(address) {
  if (!await portOpen(address, KIOSK)) return console.log(`No numbers on its screen yet: Kiosk Satellite does not answer (port ${KIOSK}). Put it on the Show, then run this again: docs/show.md.`);
  const url = `http://${address}:${KIOSK}`; let token;
  const call = async (method, path, body, type = 'application/json') => {
    const r = await fetch(`${url}/api/${path}`, { method, redirect: 'manual', signal: AbortSignal.timeout(40_000), headers: { ...(body && { 'Content-Type': type }), ...(token && { Authorization: `Bearer ${token}` }) }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) }).catch(() => { throw new Error('Kiosk Satellite stopped answering'); });
    if (!r.ok) throw new Error(`Kiosk Satellite answered ${r.status} to ${path.split('?')[0]}`);
    return r.json().catch(() => null);
  };
  const { passwordNeeded } = await call('GET', 'setup/status'), { browser, ...was } = read(SCREEN) || {};
  if (!passwordNeeded && !was.password) throw new Error('Kiosk Satellite has a password that this PC does not know. Clear the app\'s data on the Show, then run this again');
  const password = was.password || randomBytes(24).toString('base64url');
  save(SCREEN, { everyMinutes: 5, ...was, url, password });     // first, so that it is never set on the Show and lost here
  ({ token } = await call('POST', passwordNeeded ? 'setup/password' : 'login', { password }));
  await call('POST', 'files/upload?root=app&path=talk-it-done.html', page({}), 'text/html');
  const { rejected } = await call('PATCH', 'settings', { ...Object.fromEntries(OFF.map(k => [k, false])), 'kiosk.start_on_boot': true, 'browser.start_url': SHOWN });
  if (rejected.length) throw new Error(`Kiosk Satellite did not take these settings: ${rejected.join(', ')}`);
  done('Kiosk Satellite is set up: its microphone, camera and usage data are off');

  writeAtomic(unitFile(SCREEN_UNIT), screenUnit('show'), 0o644);
  for (const args of [['daemon-reload'], ['enable', '--quiet', SCREEN_UNIT], ['restart', SCREEN_UNIT]]) { const r = systemctl(...args); if (!r.ok) throw new Error(`systemctl --user ${args.join(' ')} failed:\n${r.err}`); }
  done('the numbers go to its screen, now and every five minutes');
  if (browser) console.log(`      The page is on one screen at a time, so the one in your browser is gone. ${script('screen')} brings it back, and then the Show's rests.`);
}

async function remove() {
  if (existsSync(unitFile(SCREEN_UNIT)) && !browserOf()) { systemctl('disable', '--now', SCREEN_UNIT); rmSync(unitFile(SCREEN_UNIT)); systemctl('daemon-reload'); done('no more numbers to its screen'); }
  const ha = await signInOr('the entry of the Show under Wyoming');
  if (ha) try {
    const show = await satellite(ha), before = read(SHOW)?.speakerBefore;
    if (show && (await ha.state(SPEAKER))?.state === show.entity_id) { await speakOn(ha, before || 'none'); done(`the spare speaker is ${before || 'none'} again`); }
    if (show) { await ha.remove(show.config_entry_id); done('took the Show out of Home Assistant'); }
  } finally { await ha.out(); }
  rmSync(SHOW, { force: true });
  if (read(SCREEN)?.password) console.log(`Kept: ${tilde(SCREEN)}, with the password this PC gave Kiosk Satellite.`);
}

const { values: opt } = parseArgs({ options: { address: { type: 'string' }, remove: { type: 'boolean', default: false } } });
try {
  if (opt.remove) await remove();
  else {
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(opt.address || '') || !HOMENET.test(opt.address)) throw new Error('give the Show\'s address in your home network: scripts/show --address 10.0.0.20');
    await voice(opt.address); await screen(opt.address);
  }
} catch (err) { console.error(`Stopped: ${err.message}`); process.exitCode = 1; }
