// The page of the Echo Show in a browser on this PC, with your own sessions, live. It needs scripts/install, and no Home Assistant and no Echo.
//   scripts/screen                 sets it up, and prints an address to open once, within 15 minutes. Run it again for another one
//   scripts/screen --port 4600     at another port than 4546
//   scripts/screen --remove        takes it away again, and gives the page back to an Echo Show that had it
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { CODE, CODE_MS, hash } from '../service/src/browser.mjs';
import { CONFIG, SCREEN, SCREEN_UNIT, UNIT, UNIT_FILE, browserOf, dropBrowser, parse, portOpen, screenUnit, script, systemctl, unitFile, writeAtomic } from './lib.mjs';

const done = text => console.log(`Done: ${text}`), read = f => existsSync(f) ? parse(readFileSync(f, 'utf8'), f) : null;
const ctl = (...args) => { const r = systemctl(...args); if (!r.ok) throw new Error(`systemctl --user ${args.join(' ')} failed:\n${r.err}`); };

async function setUp(wish) {
  if (!read(CONFIG)?.secret || !existsSync(UNIT_FILE)) throw new Error(`Talk It Done is not on this PC yet: run ${script('install')} first`);
  const was = read(SCREEN), old = browserOf(), port = wish ?? old?.port ?? 4546;
  if (!(Number.isInteger(port) && port >= 1024 && port <= 65535)) throw new Error('--port is a number from 1024 to 65535');
  if (await portOpen('127.0.0.1', port) && !(old?.port === port && systemctl('is-active', SCREEN_UNIT).ok)) throw new Error(`port ${port} is taken by another program. Another one: ${script('screen')} --port ${port + 54}`);
  const browser = { port, key: old?.key || randomBytes(32).toString('base64url') };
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

This browser then keeps the key, and the next time http://127.0.0.1:${port} is enough. For another browser, or when the code is used up: run this again.${read(CONFIG).mqtt?.url ? '' : '\nThe page only shows: nothing hears you, and nothing can be sent to a session from it. For that: Home Assistant, in the README.'}`);
}

const { values: opt } = parseArgs({ options: { port: { type: 'string' }, remove: { type: 'boolean', default: false } } });
try {
  if (!opt.remove) await setUp(opt.port === undefined ? undefined : Number(opt.port));
  else {
    if (!dropBrowser()) console.log('There is no page in the browser to take away.'); else done('the page in the browser is gone, and its key with it');
    if (!read(CONFIG)?.mqtt?.url && systemctl('is-active', UNIT).ok) { systemctl('stop', UNIT); done('stopped the service: without a broker nobody uses it now'); }
  }
} catch (err) { console.error(`Stopped: ${err.message}`); process.exitCode = 1; }
