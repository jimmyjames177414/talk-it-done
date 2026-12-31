// A request that is typed on the page in the browser: what may be one, and which mode holds for it. It goes the way of a spoken one from
// there on, see onType() in desk.mjs. The mode stands in screen.json and is chosen in the terminal only, with scripts/screen.
export const MODES = { conversation: 'Conversation only', supervised: 'Supervised', act: 'Acts without a yes' }, LONGEST = 4000;
export const CHANNEL = 'page';                       // what envelope.mjs seals the page's taps and words for, with the key of the page
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, TAKEN_MS = 10_000;

// browser: that part of screen.json. Only a plain true is on, and a mode that is not known is the strictest one
export const typingOf = browser => browser?.typing === true ? { on: true, mode: typeof browser.mode === 'string' && Object.hasOwn(MODES, browser.mode) ? browser.mode : 'conversation' } : null;
// Text and nothing but text: line ends stay, every other control sign goes, and so do the signs that turn the direction of writing round or are not seen at all
export const plain = t => String(t).toWellFormed().replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu, '').trim();
// What the page sends, checked: only what has the right shape goes on, and nothing beside it. -> what desk.mjs takes, or null
export function wish(d, now = Date.now()) {
  const age = now - d?.at, ok = ['type', 'yes', 'no', 'drop'].includes(d?.do) && UUID.test(d.id) && Number.isFinite(age) && age > -2000 && age < TAKEN_MS;
  if (!ok || typeof d.id !== 'string' || d.do !== 'drop' && !(typeof d.n === 'string' && /^[\w-]{8,64}$/.test(d.n))) return null;
  const w = { do: d.do, id: d.id, ...(d.do === 'drop' ? {} : { n: d.n }), age: Math.max(0, age) };
  if (d.do !== 'type') return w;
  const text = typeof d.text === 'string' ? plain(d.text) : '';
  return text && text.length <= LONGEST ? { ...w, text } : null;
}
