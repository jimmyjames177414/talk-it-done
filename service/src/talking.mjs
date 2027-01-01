// Talking on the page in the browser: its sound goes to the speech to text on this PC, and an answer comes back as sound from the voice on this PC. Both programs
// come from scripts/speech and listen on 127.0.0.1 only. The sound is held in memory for as long as that takes, and neither it nor a word of it is written anywhere.
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { marked, voiceNow, wyoming } from '../speech/voices.mjs';
import { CONFIG } from './settings.mjs';
import { plain } from './typing.mjs';

const HEARS = Number(process.env.TALK_IT_DONE_HEARS_PORT) || 10300, SPEAKS = Number(process.env.TALK_IT_DONE_SPEAKS_PORT) || 10200, VOICE = join(dirname(CONFIG), 'voice.json');
const RATE = 16_000, FORM = { rate: RATE, width: 2, channels: 1 }, HEAD = 44, SECOND = RATE * 2, HEAR_MS = 90_000, SPEAK_MS = 75_000;
export const MOST_SOUND = HEAD + 61 * SECOND, PIECE = 600;              // the page stops at 60 seconds. PIECE: characters that are spoken in one go

export function wavHead(bytes, { rate, width, channels } = FORM) {
  const h = Buffer.alloc(HEAD); h.write('RIFF', 0); h.writeUInt32LE(36 + bytes, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * width * channels, 28); h.writeUInt16LE(width * channels, 32); h.writeUInt16LE(width * 8, 34); h.write('data', 36); h.writeUInt32LE(bytes, 40);
  return h;
}
// One form and no other: 16,000 samples a second, 16 bits, one channel, with exactly the head that the page writes. -> the samples, or null
export function samples(b) {
  const bytes = b.length - HEAD;
  return bytes >= SECOND / 5 && b.length <= MOST_SOUND && bytes % 2 === 0 && wavHead(bytes).equals(b.subarray(0, HEAD)) ? b.subarray(HEAD) : null;
}

const there = port => new Promise(yes => { const c = connect({ host: '127.0.0.1', port, timeout: 2000 }), end = ok => { c.destroy(); yes(ok); }; c.on('connect', () => end(true)).on('timeout', () => end(false)).on('error', () => end(false)); });
const refused = err => err.code === 'ECONNREFUSED';
export function createTalking({ hears = HEARS, speaks = SPEAKS, voice = VOICE, choice, now = Date.now } = {}) {
  // One at a time, a few may wait, and so many in a minute: whatever goes wrong in the page, it cannot keep this PC busy
  const lane = (waiting, minute) => { let line = Promise.resolve(), n = 0, at = []; return async job => {
    at = at.filter(t => now() - t < 60_000); if (n > waiting || at.length >= minute) return { busy: true };
    n++; at.push(now()); const mine = line.then(job); line = mine.catch(() => {}); try { return await mine; } finally { n--; } }; };
  const hearing = lane(0, 20), speaking = lane(3, 60);
  return {
    async ready() { const [h, s] = await Promise.all([there(hears), there(speaks)]); return { hears: h, speaks: s }; },
    // -> { text }, or { gone } when the program is not there, { busy }, { failed }
    hear: (sound, signal) => hearing(async () => {
      const chunks = []; for (let i = 0; i < sound.length; i += SECOND) chunks.push(['audio-chunk', FORM, sound.subarray(i, i + SECOND)]);
      try { return { text: plain(await wyoming(hears, [['transcribe', { language: 'en' }], ['audio-start', FORM], ...chunks, ['audio-stop']], (type, d) => type === 'transcript' ? String(d.text ?? '') : undefined, HEAR_MS, signal)) }; }
      catch (err) { return refused(err) ? { gone: true } : { failed: true }; }
    }),
    // -> { sound }, a wav, or the same three
    speak: (text, signal) => speaking(async () => {
      const got = []; let form = null; const v = voiceNow(voice, choice);
      try {
        await wyoming(speaks, [['synthesize', { text: v ? marked(text, v) : text }]], (type, d, sound) => {
          if (type === 'audio-chunk') { form ||= { rate: d.rate, width: d.width, channels: d.channels }; got.push(sound); }
          if (type === 'error') throw new Error('it answered with an error');
          return type === 'audio-stop' || undefined;
        }, SPEAK_MS, signal);
      } catch (err) { return refused(err) ? { gone: true } : { failed: true }; }
      const all = Buffer.concat(got); return all.length ? { sound: Buffer.concat([wavHead(all.length, form), all]) } : { failed: true };
    }),
  };
}
