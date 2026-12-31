// A page in a real Chrome without a window, in real time: a film does not play on Chrome's virtual clock. And a tiny film, made here.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

export const chrome = ['google-chrome', 'chromium', 'chromium-browser'].find(c => spawnSync('which', [c]).status === 0), ffmpeg = [process.env.TALK_IT_DONE_FFMPEG, '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find(f => f && existsSync(f));
export const encode = (path, picture, ...sound) => !!ffmpeg && spawnSync(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', picture, ...sound, '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path]).status === 0;
// A Chrome with one tab open. open(address): one more. A tab is a function that runs an expression in its page and gives back the value
export async function startChrome(file, user, flags = []) {
  const address = /^http:/.test(file) ? file : `file://${file}`;        // a page of a program, or a file
  const p = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--window-size=960,454', '--remote-debugging-port=0', `--user-data-dir=${user}`, ...flags, address], { stdio: ['ignore', 'ignore', 'pipe'] });
  const gone = new Promise(r => p.on('exit', r)), kill = async () => { p.kill(); await gone; };
  try {
    const port = await new Promise((ok, no) => { let t = ''; p.on('exit', () => no(new Error('Chrome ended'))); p.stderr.on('data', d => { t += d; const m = /127\.0\.0\.1:(\d+)/.exec(t); if (m) ok(m[1]); }); });
    const join = async tab => {
      const ws = new WebSocket(tab.webSocketDebuggerUrl), waits = new Map(); let n = 0; await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; }); ws.onmessage = m => { const d = JSON.parse(m.data); waits.get(d.id)?.(d.result); waits.delete(d.id); };
      const send = (method, params = {}) => new Promise(ok => { waits.set(++n, ok); ws.send(JSON.stringify({ id: n, method, params })); });
      const run = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'the page failed'); return r?.result.value; };
      return Object.assign(run, { send });
    };
    let tab; for (let i = 0; i < 400 && !tab; i++) { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.url.startsWith(address.slice(0, 5))); if (!tab) await new Promise(r => setTimeout(r, 50)); }
    const first = await join(tab);
    return { first, open: async url => join(await (await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json()),
      async close() { void first.send('Browser.close'); await Promise.race([gone, new Promise(r => setTimeout(r, 3000))]); await kill(); } };      // killed at once, its helpers would go on writing for a while
  } catch (err) { await kill(); throw err; }
}
// ready: what must be there before steps run. What they return comes back
export async function inChrome(file, user, ready, steps, flags = []) {
  const c = await startChrome(file, user, flags);
  try {
    for (let i = 0; i < 400 && !await c.first(ready).catch(() => false); i++) await new Promise(r => setTimeout(r, 50));      // the page may not be in yet, on a busy PC for long
    return JSON.parse(await c.first(`Promise.resolve().then(${steps}).then(JSON.stringify)`));
  } finally { await c.close(); }
}
