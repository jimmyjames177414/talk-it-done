// A request that is typed or spoken on the page in the browser: what may be one, and which mode holds for it. It goes the way of a spoken one from
// there on, see onType() in desk.mjs. The mode stands in screen.json and is chosen in the terminal only, with scripts/screen.
// And what stands on that page: an answer and a question to read, where speech.mjs makes them ready to be heard.
import { keysOut, needs } from './speech.mjs';
export const MODES = { conversation: 'Conversation only', supervised: 'Supervised', act: 'Acts without a yes' }, LONGEST = 4000;
export const CHANNEL = 'page';                       // what envelope.mjs seals the page's taps and words for, with the key of the page
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

// browser: that part of screen.json. Only a plain true is on, and a mode that is not known is the strictest one. home: Home Assistant is set up and holds the mode, which may be
// one that acts: then it is on only when it was asked for since, with --typing on
export const typingOf = (browser, home = false) => browser?.typing === true && (!home || browser.withHome === true) ? { on: true, mode: typeof browser.mode === 'string' && Object.hasOwn(MODES, browser.mode) ? browser.mode : 'conversation' } : null;
// Text and nothing but text: line ends stay, every other control sign goes, and so do the signs that turn the direction of writing round or are not seen at all
export const plain = t => String(t).toWellFormed().replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n').replace(/\t/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff\u{e0000}-\u{e007f}]/gu, '').trim();
// What the page sends, checked: only what has the right shape goes on, and nothing beside it. -> what desk.mjs takes, or null
// Its age counts from here. The browser may have another clock, as one in Windows has beside WSL
// talk: spoken while no session was open, so it has none. spoken: the words come from speech to text. film: 'gone' when no video stood on the page while they were spoken
export function wish(d) {
  const talk = d?.do === 'talk'; if (!['type', 'talk', 'yes', 'no', 'drop', 'answer'].includes(d?.do) || !talk && (typeof d.id !== 'string' || !UUID.test(d.id)) || typeof d.n !== 'string' || !/^[\w-]{8,64}$/.test(d.n)) return null;
  const w = { do: d.do, ...(talk ? {} : { id: d.id }), n: d.n, age: 0, ...(d.do === 'type' && d.spoken === true ? { spoken: true } : {}), ...((talk || d.do === 'type' && d.spoken === true) && d.film === 'gone' ? { film: 'gone' } : {}) };
  if (d.do === 'answer') {                          // to a question with choices: which of them, or own words, for each question. questions.mjs says whether that is a whole answer
    const ok = Array.isArray(d.choices) && d.choices.length > 0 && d.choices.length <= 8 && d.choices.every(c => Array.isArray(c?.picks) && c.picks.length <= 12 && c.picks.every(Number.isInteger) && typeof c.own === 'string' && c.own.length <= LONGEST);
    return ok ? { ...w, choices: d.choices.map(c => ({ picks: [...c.picks], own: plain(c.own) })) } : null;
  }
  if (d.do !== 'type' && !talk) return w;
  const text = typeof d.text === 'string' ? plain(d.text) : '';
  return text && text.length <= LONGEST ? { ...w, text } : null;
}

// ---- To read ----
const LINE = word => new RegExp(String.raw`^[ \t>*_#-]*${word}:[*_]*[ \t]*(.*)$`, 'gim'), NEEDS = LINE('Needs yes'), SPOKEN = LINE('Spoken'), KIND = { delete: 'delete', push: 'push or publish', message: 'send a message to a person' };
// What the user's yes would allow, in the same words each time
export const wants = sure => `It wants to: ${sure.map(k => KIND[k]).join(', ')}.`;
// All of a question that waits for a yes, as it was written: from the first "Spoken:" to the end, or the whole answer when there is no such line. '' when nothing is asked.
// What stands beside the kinds in "Needs yes:" comes after it
export function question(text) {
  if (!needs(text).length) return '';
  const own = plain(text), beside = [...own.matchAll(NEEDS)].map(m => m[1].trim()).filter(l => /[^\s,.*_]/.test(l.replace(/\b(?:delete|push|message|and)\b/gi, ''))), rest = own.replace(NEEDS, ''), at = rest.search(SPOKEN);
  const asked = rest.slice(Math.max(0, at)).replace(SPOKEN, '$1').replace(/\n\s*\n/g, '\n').trim();
  return asked && [asked, ...beside].join('\n');
}
// An answer: names, paths and commands stay as they are, only the marks of Markdown go. The page puts it in as text, whatever it holds
export function readable(text) {
  const code = [], own = plain(text), rest = own.replace(NEEDS, '').replace(SPOKEN, needs(text).length ? '$1' : '');
  return (keysOut(rest.trim() ? rest : own.replace(SPOKEN, '$1'))).replace(/^[ \t]*```[^\n]*\n([\s\S]*?)(?:^[ \t]*```[ \t]*$|$(?![^]))|`([^`\n]+)`/gm, (_, block, name) => `\u0001${code.push(block?.trimEnd() ?? name) - 1}\u0002`)
    .replace(/^\s*(?:[-*_=] ?){3,}$|^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-*:?[ \t]*)+$/gm, '').replace(/^[ \t]*\|(.*)\|[ \t]*$/gm, (_, row) => row.trim()).replace(/^[ \t]*(?:#{1,6}|>)[ \t]+/gm, '')
    .replace(/!?\[([^\]\n]+)\]\(([^)\n]+)\)/g, (_, name, to) => name === to ? to : `${name} (${to})`)
    .replace(/(?<![\w/*])\*\*(?=\S)(.+?)(?<=\S)\*\*(?![\w/*])/g, '$1').replace(/(?<![\w/*])\*(?=[^\s*])([^*\n]+?)(?<=\S)\*(?![\w/*])/g, '$1').replace(/~~(?=\S)(.+?)(?<=\S)~~/g, '$1')
    .replace(/\n\s*\n/g, '\n').replace(/\u0001(\d+)\u0002/g, (_, i) => code[i]).trim();
}
