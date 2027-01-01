// The page of the Echo Show in a browser on this PC, with your own sessions, live. You can type to them there, and after scripts/speech talk to them. It needs scripts/install, and no Home Assistant and no Echo.
//   scripts/screen                 sets it up, and prints an address to open once, within 15 minutes. Run it again for another one
//   scripts/screen --port 4600     at another port than 4546
//   scripts/screen --typing off    nothing can be typed or said to a session there any more. --typing on brings it back, and switches it on where Home Assistant is set up
//   scripts/screen --mode MODE     what a typed request may do, without Home Assistant: conversation (it only reads and answers), supervised (it asks in the session's terminal) or act
//   scripts/screen --remove        takes it away again, and gives the page back to an Echo Show that had it
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { CODE, CODE_MS, hash } from '../service/src/browser.mjs';
import { createClaude } from '../service/src/claude.mjs';
import { MODES, typingOf } from '../service/src/typing.mjs';
import { CONFIG, SCREEN, SCREEN_UNIT, SPEECH_UNITS, STATE, UNIT, UNIT_FILE, browserOf, dropBrowser, parse, portOpen, screenUnit, script, systemctl, unitFile, writeAtomic } from './lib.mjs';

const done = text => console.log(`Done: ${text}`), read = f => existsSync(f) ? parse(readFileSync(f, 'utf8'), f) : null;
const ctl = (...args) => { const r = systemctl(...args); if (!r.ok) throw new Error(`systemctl --user ${args.join(' ')} failed:\n${r.err}`); };

// What a request typed there may do, said each time it is set up
const says = (t, home) => !t ? `Typing is off${home ? '. With Home Assistant the mode on its dashboard would hold for it, and that may be one that acts' : ': the page only shows'}. ${script('screen')} --typing on changes that.` : `You can type to a session there: click one, and type below it. ${home ? 'The mode is the one on the dashboard of Home Assistant, and Voice has to be on.' : `Mode: ${MODES[t.mode]}. ${{ conversation: 'A session may read and answer, and change nothing.', supervised: 'A session may read. For everything else it asks in its terminal.', act: 'A session does what you type as if you had typed it in its terminal. The usual commands that delete, publish or write to a person wait for your Yes on the page. That is a net with holes: docs/safety.md.' }[t.mode]}\n${t.mode === 'act' ? '' : 'That holds until you type something in the terminal of that session, also for a job it still has to finish. '}Another mode: ${script('screen')} --mode ${Object.keys(MODES).filter(m => m !== t.mode).join(' or ')}.`} No typing at all: ${script('screen')} --typing off`;

// The button to talk goes the same way as the field, and needs the two speech programs
const talks = () => `\n${SPEECH_UNITS.every(u => existsSync(unitFile(u))) ? 'You can talk there too: hold the button below the page.' : `To talk there too: ${script('speech')}`}`;

async function setUp({ port: wish, mode, typing }) {
  if (!read(CONFIG)?.secret || !existsSync(UNIT_FILE)) throw new Error(`Talk It Done is not on this PC yet: run ${script('install')} first`);
  const was = read(SCREEN), old = browserOf(), port = wish ?? old?.port ?? 4546;
  if (!(Number.isInteger(port) && port >= 1024 && port <= 65535)) throw new Error('--port is a number from 1024 to 65535');
  if (await portOpen('127.0.0.1', port) && !(old?.port === port && systemctl('is-active', SCREEN_UNIT).ok)) throw new Error(`port ${port} is taken by another program. Another one: ${script('screen')} --port ${port + 54}`);
  const home = !!read(CONFIG).mqtt?.url;
  if (mode !== undefined && !Object.hasOwn(MODES, mode)) throw new Error(`--mode is one of ${Object.keys(MODES).join(', ')}`);
  if (mode !== undefined && home) throw new Error('Home Assistant is set up, so the mode is chosen on its dashboard');
  if (typing !== undefined && !['on', 'off'].includes(typing)) throw new Error('--typing is on or off');
  // On unless it was switched off here: whoever runs this asked for the page, only the key opens it, and the first mode changes nothing. Beside Home Assistant, whose mode
  // may be one that acts, only after --typing on
  const browser = { port, key: old?.key || randomBytes(32).toString('base64url'), typing: typing ? typing === 'on' : old?.typing !== false, mode: mode || typingOf({ ...old, typing: true }).mode, ...(home && typing !== 'off' && (typing || old?.withHome) ? { withHome: true } : {}) };
  writeAtomic(SCREEN, `${JSON.stringify({ everyMinutes: 5, ...was, browser }, null, 2)}\n`);
  if (was?.url && !old) done(`the page is in the browser now, and rests on your Echo Show. ${script('screen')} --remove gives it back`);
  mkdirSync(dirname(UNIT_FILE), { recursive: true }); writeAtomic(unitFile(SCREEN_UNIT), screenUnit('screen'), 0o644);
  // The page first: then it is there when the service tells of the sessions
  ctl('daemon-reload'); ctl('enable', '--quiet', SCREEN_UNIT); ctl('restart', SCREEN_UNIT);
  for (let i = 0; !await portOpen('127.0.0.1', port); i++) { if (i > 60) throw new Error(`the page does not come up. journalctl --user -u ${SCREEN_UNIT} -n 30 says why`); await new Promise(r => setTimeout(r, 250)); }
  ctl('enable', '--quiet', UNIT); ctl('restart', UNIT);
  const code = randomBytes(32).toString('base64url'); mkdirSync(dirname(CODE), { recursive: true, mode: 0o700 }); writeAtomic(CODE, JSON.stringify({ hash: hash(code).toString('hex'), until: Date.now() + CODE_MS }));
  done('the page runs, also after a restart of this PC');
  console.log(`
Open this in a browser on this PC, within 15 minutes. It works once:

  http://127.0.0.1:${port}/#code=${code}

This browser then keeps the key, and the next time http://127.0.0.1:${port} is enough. For another browser, or when the code is used up: run this again.\n\n${says(typingOf(browser, home), home)}${typingOf(browser, home) ? talks() : ''}`);
}

const { values: opt } = parseArgs({ options: { port: { type: 'string' }, remove: { type: 'boolean', default: false }, mode: { type: 'string' }, typing: { type: 'string' } } });
try {
  if (!opt.remove) await setUp({ ...opt, port: opt.port === undefined ? undefined : Number(opt.port) });
  else {
    if (!dropBrowser()) console.log('There is no page in the browser to take away.'); else done('the page in the browser is gone, and its key with it');
    if (!read(CONFIG)?.mqtt?.url && systemctl('is-active', UNIT).ok) { systemctl('stop', UNIT); done('stopped the service: without a broker nobody uses it now'); }
    if (existsSync(STATE)) { const c = createClaude({ state: STATE }); c.restrainTyped(); if (!systemctl('is-active', UNIT).ok) c.followEnds(false); }      // what still works on a typed request may only read from here on
  }
} catch (err) { console.error(`Stopped: ${err.message}`); process.exitCode = 1; }
