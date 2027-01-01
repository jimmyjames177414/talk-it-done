// The voices scripts/speech can give Talk It Done, and how to ask a text to speech program for a sentence over Wyoming.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { ASSISTANTS, CHOICE, chosen } from '../src/assistants.mjs';

const piper = (model, about) => ({ engine: 'piper', voice: model, about }), kokoro = (voice, about) => ({ engine: 'kokoro', voice, about }), pocket = (voice, about) => ({ engine: 'pocket', voice, about });
const qwen = (model, voice, about) => ({ engine: 'qwen', model, voice, about });
// Only voices that anybody may use, also for money. Where each comes from, and under which licence: service/speech/VOICES.md
export const DEFAULT = 'piper-ljspeech-high';
const HERE = import.meta.dirname, recorded = v => ['flac', 'txt'].every(e => existsSync(join(HERE, `${v}.${e}`)));
export const VOICES = {
  [DEFAULT]: piper('en_US-ljspeech-high', 'a woman, plain and clear'),
  'piper-ljspeech-medium': piper('en_US-ljspeech-medium', 'the same woman, quicker to begin'),
  'piper-kristin-medium': piper('en_US-kristin-medium', 'a woman'),
  'piper-norman-medium': piper('en_US-norman-medium', 'a man'),
  'kokoro-af_heart': kokoro('af_heart', 'a woman, warm'),
  'kokoro-af_bella': kokoro('af_bella', 'a woman, lively'),
  'kokoro-af_nicole': kokoro('af_nicole', 'a woman, close to a whisper'),
  'kokoro-am_michael': kokoro('am_michael', 'a man'),
  'kokoro-am_fenrir': kokoro('am_fenrir', 'a man, deeper'),
  'kokoro-bf_emma': kokoro('bf_emma', 'a woman, British'),
  'pocket-alba': pocket('alba', 'a woman'),
  'pocket-eve': pocket('eve', 'a woman'),
  'pocket-michael': pocket('michael', 'a man'),
  'qwen0.6b-bright': qwen('0.6B', 'bright', 'a woman, cheerful: Just Rachel'),
  'qwen0.6b-line': qwen('0.6B', 'line', 'a woman, soft and a little smoky: Line Rachel'),
  'qwen0.6b-nora': qwen('0.6B', 'nora', 'a woman, clear and even'),
  'qwen0.6b-calm': qwen('0.6B', 'calm', 'a woman, soft and slow'),
  'qwen1.7b-nora': qwen('1.7B', 'nora', 'a woman, clear and even, the larger model'),
  'qwen1.7b-bright': qwen('1.7B', 'bright', 'a woman, cheerful, the larger model'),
  'qwen1.7b-calm': qwen('1.7B', 'calm', 'a woman, soft and slow, the larger model'),
};
// A recording of your own, <name>.flac with its words in <name>.txt, is a voice too: qwen0.6b-<name>
for (const f of readdirSync(HERE)) { const n = /^([a-z]+)\.flac$/.exec(f)?.[1]; if (n && recorded(n)) VOICES[`qwen0.6b-${n}`] ??= qwen('0.6B', n, 'your own recording'); }
export function find(name) {
  const key = name.toLowerCase().replace(/\.wav$/, '');
  if (VOICES[key]) return key;
  throw new Error(`there is no voice "${name}". scripts/speech --voices lists them`);
}

// The voice follows the assistant on the Show, but only while the voice chosen for this PC is itself one of theirs. -> does this one?
export const follows = name => VOICES[name]?.engine === 'qwen' && ASSISTANTS.some(a => a.voice === VOICES[name].voice);
// The recording to speak with now, or '' for the voice that voice.py was started with. file: what scripts/speech remembers
export function voiceNow(file, choice = CHOICE) {
  try { if (follows(JSON.parse(readFileSync(file, 'utf8')).voice) && existsSync(choice)) return ASSISTANTS.find(a => a.id === chosen(choice)).voice; } catch {}
  return '';
}
// Home Assistant keeps the sound of a text and plays it again for the same text, so the same words for another voice have to be another text.
// The name of the voice stands in front in tag characters, which no screen shows; voice.py reads it and takes it away
export const marked = (text, voice) => [...voice].map(c => String.fromCodePoint(0xE0000 + c.charCodeAt(0))).join('') + text.replace(/[\u{E0000}-\u{E007F}]/gu, '');
// Puts those marks on what goes to Home Assistant. file, choice: as for voiceNow
export const createCast = ({ file, choice = CHOICE }) => ({
  mark(body) {
    const v = voiceNow(file, choice); if (!v) return body;
    return { ...body, ...(body.speech && { speech: marked(body.speech, v) }), ...(body.pieces && { pieces: body.pieces.map(p => marked(p, v)) }) };
  },
});

// Sends events, [type, data, sound] each, and gives each one that comes back to seen(type, data, sound), until that returns something. signal: nobody wants it any more
export function wyoming(port, events, seen, ms = 30_000, signal) {
  return new Promise((done, no) => {
    if (signal?.aborted) return no(new Error('not wanted any more'));
    const c = connect({ host: '127.0.0.1', port }), end = (f, v) => { clearTimeout(timer); c.destroy(); f(v); }, timer = setTimeout(() => end(no, new Error(`no answer in ${ms / 1000} seconds`)), ms);
    let buf = Buffer.alloc(0); signal?.addEventListener('abort', () => end(no, new Error('not wanted any more')), { once: true });
    c.on('connect', () => { for (const [type, data = {}, sound] of events) { c.write(`${JSON.stringify({ type, data, ...(sound && { payload_length: sound.length }) })}\n`); if (sound) c.write(sound); } });
    c.on('error', err => end(no, err)); c.on('close', () => end(no, new Error('the connection was closed')));
    c.on('data', more => {
      buf = Buffer.concat([buf, more]);
      try {
        for (let nl; (nl = buf.indexOf(10)) >= 0;) {
          const h = JSON.parse(buf.subarray(0, nl)), a = nl + 1 + (h.data_length || 0), b = a + (h.payload_length || 0);
          if (buf.length < b) return;
          const data = { ...h.data, ...(h.data_length && JSON.parse(buf.subarray(nl + 1, a))) }, sound = buf.subarray(a, b); buf = buf.subarray(b);
          const v = seen(h.type, data, sound); if (v !== undefined) return end(done, v);
        }
      } catch (err) { end(no, err); }
    });
  });
}
// What the program says about itself. Ours puts how its voice is doing where a version goes: ready, loading, card busy, failed
export const describe = port => wyoming(port, [['describe']], (type, d) => type === 'info' ? d.tts?.find(t => t.installed)?.voices || [] : undefined, 5000);
export async function speak(port, text = 'This is how I sound from now on.') {          // seconds of sound, which goes nowhere
  let seconds = 0;
  return wyoming(port, [['synthesize', { text }]], (type, d, sound) => {
    if (type === 'audio-chunk') seconds += sound.length / (d.rate * d.width * d.channels);
    if (type === 'error') throw new Error('it answered with an error');
    return type === 'audio-stop' ? seconds : undefined;
  });
}
