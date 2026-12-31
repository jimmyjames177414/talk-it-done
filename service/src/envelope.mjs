// Every MQTT message is { b: "<json text>", s: "<hmac>" }. The HMAC covers the topic and the text, so another device on
// the same broker can neither send Claude a prompt nor make the Echo speak, whatever its broker login allows.
// custom_components/talk_it_done/envelope.py is the other end; keep the two the same.
import { createHmac, timingSafeEqual } from 'node:crypto';

const mac = (secret, topic, text) => createHmac('sha256', secret).update(`${topic}\n${text}`).digest('hex');

export function seal(secret, topic, body) {
  const b = JSON.stringify(body);
  return JSON.stringify({ b, s: mac(secret, topic, b) });
}
export function unseal(secret, topic, payload) {
  try {
    if (payload.length > 65536) return null;
    const { b, s } = JSON.parse(payload.toString());
    const want = Buffer.from(mac(secret, topic, b)), got = Buffer.from(String(s));
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    const body = JSON.parse(b);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch { return null; }
}
