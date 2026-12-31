#!/usr/bin/env node
// The talk-it-done service: dials out to the Mosquitto broker beside Home Assistant and joins it to claude.mjs and desk.mjs.
// Opens no port. Config: ~/.config/talk-it-done/config.json (TALK_IT_DONE_CONFIG), state: ~/.local/state/talk-it-done (TALK_IT_DONE_STATE).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, watch } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import mqtt from 'mqtt';
import { createClaude, writePrivate } from './claude.mjs';
import { createDesk } from './desk.mjs';
import { seal, unseal } from './envelope.mjs';
import { ACT, BOARD, CONFIG as SCREEN, DO, MOOD, PLAYING, SCREEN_DIR, SPOKEN, TAP, TURNS, inBrowser } from './screen.mjs';
import { createMedia } from './media.mjs';
import { sceneMs } from './scenes.mjs';
import { settings } from './settings.mjs';
import { find, localDay, shelf } from './videos.mjs';
import { createCast } from '../speech/voices.mjs';

const STATE = process.env.TALK_IT_DONE_STATE || join(homedir(), '.local/state/talk-it-done');
const CONFIG = process.env.TALK_IT_DONE_CONFIG || join(homedir(), '.config/talk-it-done/config.json');
const log = m => console.log(m);                       // the journal: never a prompt, an answer, a password or a secret
const fail = m => { console.error(m); process.exit(78); };   // 78 = bad config: systemd does not restart on it

let config;
try {
  if (statSync(CONFIG).mode & 0o077) fail(`${CONFIG} can be read by others: chmod 600 it`);
  config = JSON.parse(readFileSync(CONFIG, 'utf8'));
} catch (err) { fail(`cannot read ${CONFIG}: ${err instanceof SyntaxError ? 'it is not valid JSON' : err.code || 'unknown error'}`); }   // JSON's own message quotes the file
if (!/^[0-9a-f]{64}$/.test(config.secret || '')) fail('config.json has no 64-digit secret: run scripts/install');
// Without a broker nobody can speak, and nothing is ever sent to a session. It runs all the same for a page in the browser, which then only shows
const voice = !!config.mqtt?.url;
if (!voice && !inBrowser()) fail('config.json has no mqtt.url yet: run scripts/install');
if (voice && (!config.mqtt.username || !config.mqtt.password)) fail('config.json needs mqtt.username and mqtt.password: the broker login is not optional');

mkdirSync(STATE, { recursive: true, mode: 0o700 });
const file = join(STATE, 'state.json');
let saved = {}; try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch {}

const T = n => `talkitdone/${n}`;
const client = !voice ? { connected: false, on() {}, publish: (_topic, _text, _how, then) => then?.(), end: (_now, _how, then) => then?.() } : mqtt.connect(config.mqtt.url, {
  username: config.mqtt.username, password: config.mqtt.password, clientId: `talk-it-done-${process.pid}`, clean: true, keepalive: 30,
  reconnectPeriod: 3000, connectTimeout: 10_000, ca: config.mqtt.caFile ? readFileSync(config.mqtt.caFile) : undefined,
  will: { topic: T('online'), payload: 'offline', qos: 1, retain: true },
});
// What will be spoken carries the voice it is for, see voices.mjs
const cast = createCast({ file: join(dirname(CONFIG), 'voice.json') });
const publish = (kind, body) => { if (client.connected) client.publish(T(kind), seal(config.secret, T(kind), { ts: Date.now(), ...(kind === 'state' ? body : cast.mark(body)) }), { qos: kind === 'state' ? 0 : 1 }); };
const claude = createClaude({ state: STATE });
// For the Show's screen, if screen.mjs keeps one: it takes the file away as it reads it
const tell = (file, body) => { if (existsSync(join(file, '..'))) writePrivate(file, JSON.stringify({ at: Date.now(), ...body })); };
const video = {
  state: () => { try { return Date.now() - statSync(PLAYING).mtimeMs < 10_000 ? readFileSync(PLAYING, 'utf8') : 'gone'; } catch { return 'gone'; } },
  // -> what to call it, or '' when there is none
  start({ part, day } = {}) {
    const v = existsSync(SCREEN_DIR) && find(shelf(), { part, day });
    if (!v) return '';
    tell(DO, { do: 'start', id: v.id });
    const back = Math.round((Date.parse(localDay()) - Date.parse(v.day)) / 86_400_000);
    return `the ${v.part ? `${v.part.toLowerCase()} ` : ''}video from ${back === 0 ? 'today' : back === 1 ? 'yesterday' : new Date(`${v.day}T12:00`).toLocaleDateString('en-US', { weekday: 'long' })}`;
  },
  open: page => { tell(DO, { do: 'open', page }); return existsSync(SCREEN_DIR); },
  steer: (what, seconds) => { tell(DO, { do: what, seconds }); if (what === 'stop') rmSync(PLAYING, { force: true }); },
};
const show = (you, text, check, seconds, n) => tell(SPOKEN, { you, text, check, seconds, n }), mood = (m, aside) => tell(MOOD, { mood: m, aside }), board = b => tell(BOARD, b), turns = list => tell(TURNS, { turns: list }), scene = name => { tell(ACT, { name }); return sceneMs(name, SCREEN); };
// Only where there is a Show to tap on. TALK_IT_DONE_PAUSE: a pretend program, for the tests
const pauses = createMedia({ log, ...(process.env.TALK_IT_DONE_PAUSE ? { command: () => JSON.parse(process.env.TALK_IT_DONE_PAUSE) } : {}) }), media = { ...pauses, ready: () => { if (existsSync(SCREEN_DIR)) pauses.ready(); } };
const desk = createDesk({ claude, config: { ...config, ...settings(config) }, publish, show, mood, scene, board, turns, video, saved, media, save: s => writePrivate(file, JSON.stringify(s)), log });

let up = false;
client.on('connect', () => {
  client.subscribe([T('request'), T('control'), T('ear')], { qos: 1 }, (err, granted) => {
    if (err || granted.some(g => g.qos > 2)) return log('the broker refused the talkitdone topics: check its access list');
    if (!up) log('connected to the broker');
    up = true; desk.onConnection(true); client.publish(T('online'), 'online', { qos: 1, retain: true }); desk.state(true);
  });
});
client.on('close', () => { if (up) log('lost the broker, retrying'); up = false; desk.onConnection(false); });
let lastError = '';
client.on('error', err => { if (err.message !== lastError) log(`broker: ${lastError = err.message}`); });
client.on('message', (topic, payload, packet) => {
  if (packet.retain) return log(`${topic}: refused, retained`);        // an old message the broker kept
  const body = unseal(config.secret, topic, payload);
  if (!body || !Number.isFinite(body.ts)) return log(`${topic}: refused, not signed by Home Assistant`);
  if (topic === T('control')) desk.onControl(body); else if (topic === T('request')) desk.onRequest(body); else if (topic === T('ear')) desk.onEar(body);
});

// What the user tapped on the Show. screen.mjs writes a file for each time it looked
let watched = false;
function taps() {
  if (!existsSync(SCREEN_DIR)) return;
  if (!watched) { watched = true; watch(SCREEN_DIR, (_, name) => { if (name?.startsWith(TAP)) { try { taps(); } catch {} } }); }      // the next look takes them
  for (const f of readdirSync(SCREEN_DIR).filter(n => n.startsWith(TAP) && n.endsWith('.json')).sort()) {
    try {
      let t; try { t = JSON.parse(readFileSync(join(SCREEN_DIR, f), 'utf8')); } finally { rmSync(join(SCREEN_DIR, f), { force: true }); }
      for (const tap of t.taps) desk.onTap({ ...tap, age: tap.age + Date.now() - t.at });
    } catch (err) { if (err.code !== 'ENOENT') log(`a tap was not taken: ${err.code || err.name}`); }
  }
}

let busy = false;
async function tick() { if (busy) return; busy = true; try { taps(); await desk.tick(); } catch (err) { log(`tick failed: ${err.message}`); } finally { busy = false; } }
setInterval(tick, 1500);
setInterval(() => desk.state(true), 30_000);
// For scripts/doctor: is the broker there, and did Home Assistant speak lately? Nothing about what was said.
setInterval(() => writePrivate(join(STATE, 'status.json'), JSON.stringify({ at: Date.now(), pid: process.pid, broker: up, ...desk.health() })), 5000);
let soon; watch(claude.eventsDir, () => { clearTimeout(soon); soon = setTimeout(tick, 40); });   // the hook wrote something
setInterval(() => { const l = claude.sessions(); if (l.fresh) claude.tidy(new Set(l.sessions.map(s => s.id))); }, 3_600_000);
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { client.publish(T('online'), 'offline', { qos: 1, retain: true }, () => client.end(false, {}, () => process.exit(0))); setTimeout(() => process.exit(0), 1500); });
log(`talk-it-done started${voice ? '' : ', no voice yet: there is no broker'}`);
