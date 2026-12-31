// Stand-ins for the two speech programs: they speak the same protocol (Wyoming), write down what they got, and answer what the test says
import { createServer } from 'node:net';

export const RATE = 22_050;
export async function speakers({ words = () => 'What is left?', seconds = () => .4, late = 0, port = 0 } = {}) {
  const heard = [], said = [], ends = new Set(); let cut = 0;
  const event = (type, data = {}, sound = Buffer.alloc(0)) => Buffer.concat([Buffer.from(`${JSON.stringify({ type, data, payload_length: sound.length })}\n`), sound]);
  const s = createServer(c => {
    ends.add(c); let buf = Buffer.alloc(0), sound = [], form = null, done = false; const later = f => setTimeout(() => { if (!c.destroyed) { done = true; f(); } }, late);
    c.on('error', () => {}).on('close', () => { ends.delete(c); if (!done && (sound.length || form)) cut++; }).on('data', d => {
      buf = Buffer.concat([buf, d]);
      for (let nl; (nl = buf.indexOf(10)) >= 0;) {
        const h = JSON.parse(buf.subarray(0, nl)), end = nl + 1 + (h.payload_length || 0); if (buf.length < end) return;
        const payload = Buffer.from(buf.subarray(nl + 1, end)); buf = buf.subarray(end);
        if (h.type === 'audio-start') form = h.data; if (h.type === 'audio-chunk') sound.push(payload);
        if (h.type === 'audio-stop') { heard.push({ form, sound: Buffer.concat(sound) }); later(() => { const text = words(heard.at(-1), heard.length); if (text === null) c.destroy(); else c.write(event('transcript', { text })); }); }
        if (h.type === 'synthesize') { said.push(h.data.text); form = {}; later(() => { const f = { rate: RATE, width: 2, channels: 1 }, n = Math.round(seconds(h.data.text) * RATE), tone = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) tone.writeInt16LE(Math.round(9000 * Math.sin(i / 8)), i * 2); c.write(event('audio-start', f)); if (n) c.write(event('audio-chunk', f, tone)); c.write(event('audio-stop')); }); }
      }
    });
  });
  await new Promise(r => s.listen(port, '127.0.0.1', r)); s.unref();
  return { port: s.address().port, heard, said, cut: () => cut, close: () => { for (const c of ends) c.destroy(); return new Promise(r => s.close(r)); } };
}
