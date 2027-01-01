// Turning Claude's written answers into something fit for a loudspeaker.
// A secret by the word before it. SAYS: words that tell of a password and are none ("the password is wrong"); after a "=" there is no such word
const WORD = 'pass ?word|passwd|pwd|passcode|passphrase|secret|token|api[ _-]?key|access[ _-]?key|private[ _-]?key|client[ _-]?secret';
const SAYS = `something|a|an|the|this|that|it|its|my|your|our|their|one|not|no|none|now|still|in|on|at|from|for|with|by|only|also|always|never|already|too|very|so|there|here|empty|missing|wrong|right|correct|incorrect|valid|invalid|expired|required|optional|needed|set|unset|stored|saved|kept|hidden|checked|changed|unchanged|read|sent|used|unused|gone|safe|ready|done|long|short|old|new|weak|strong|different|be|have|get|make|i|we|you|he|she|they`;
const VALUE = `(?:"[^"\\n\\u0001]+"?|'[^'\\n\\u0001]+'?|["'\`*]*[^\\s"'\`\\u0001]+?(?=[.,;:!?)*]*(?:[\\s"'\`\\u0001]|$)))`, PLAIN = `(?!(?:${SAYS})(?![\\w-]|['.]\\w))`, IS = `(?:\\s+(?:is|was)\\b\\s*(?:(?:now|still)\\s+)?[:=]?|\\s*[:=])\\**\\s*${PLAIN}${VALUE}`;
const PRIVATE = [
  [/-----BEGIN [^-]+-----[\s\S]*?(?:-----END [^-]+-----|$)/g, ' something private '],
  [/\beyJ[\w-]{8,}\.[\w-]+(?:\.[\w-]*)?/g, ' something private '],
  [/\b(?:sk|pk|rk|ghp|gho|ghs|ghu|github_pat|glpat|xox[abprs]|hf|npm)[-_][\w-]{8,}/gi, ' something private '],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{12,}/g, ' something private '],
  // DB_PASSWORD=..., dbPassword=..., --token=... A number after "tokens" is a count
  [new RegExp(`(?<![\\w-])((?:[\\w-]{0,40}[_-])?(?:${WORD.replaceAll(' ?', '')}|(?<=_)pass)s?(?:[_-][a-z0-9]{1,20}){0,4}|\\w{1,40}(?:password|passwd|secret|token|apikey|accesskey))["'\`]?\\s*=(?!=)>?\\s*(?!(?<=tokens\\s*=\\s*)\\d+\\b)${VALUE}`, 'gi'), '$1 is something private'],
  // The password is ..., "db_password": ..., password for admin: ..., password (admin): ...
  [new RegExp(`\\b((?:[\\w-]{0,40}[_-]|\\w{1,40}(?=password|secret|token))?(?:${WORD}|connection string|bearer))\\b["'\`*]*(?:${IS}|\\s+to\\s+${PLAIN}${VALUE})`, 'gi'), '$1 is something private'],
  [new RegExp(`\\b((?:${WORD})(?: (?:for|on|at)(?: [\\w@.-]+){1,4}?| \\([^()\\n]{1,40}\\)))["'\`*]*${IS}`, 'gi'), '$1 is something private'],
  [/(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, ' an email address '],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ' an ID '],
  [/(?<![\w+/=-])(?=[\w+/=-]*\d)(?=[\w+/=-]*[a-zA-Z])[\w+/=-]{20,}/g, ' an ID '],
  [/\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,}\b/gi, ' an ID '],
  [/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, ' an address '],
  [/\b\d(?:[ -]?\d){11,18}\b/g, ' a long number '],
];
// For the page in the browser, where the rest may be read: only what has the shape of a key goes
export const keysOut = text => PRIVATE.slice(0, 4).reduce((t, [re]) => t.replace(re, '(a key, left out)'), text);
const PATHS = [
  [/\b(?:(?:https?|ftp|file|ssh|mqtts?):\/\/|www\.)\S+?(?=[.,;:!?)\]]*(?:\s|$))/gi, ' a link '],
  [/(?<![\w/])(?:~|\.{1,2})?(?:\/[\w.@+-]+){2,}\/?/g, ' a file '],
  [/\b[A-Za-z]:\\[^\s"']+/g, ' a file '],
  [/(?<![\w/])(?:[\w.@+-]+\/){2,}[\w.@+-]*/g, ' a file '],
  [/(?<![\w/])[\w@+-]+\/[\w@+-]*\.[A-Za-z]\w{0,5}(?::\d+)?\b/g, ' a file '],
  [/(?<![\w.])\.?[\w-]+\.(?:[cm]?[jt]sx?|py|json|ya?ml|md|html?|s?css|sh|tf|tfvars|toml|lock|sql|txt|csv|xml|env|go|rs|java|rb|ini|cfg|conf|log)(?::\d+)?\b/gi, ' a file '],
];
const NAME_IN_CODE = /^[\w.-]+$/;      // a name in code marks is still a name; what may not be said is taken out below
const PLAIN_CODE = /^[A-Za-z][A-Za-z' -]{0,40}$/;

// The last guard before anything is spoken. Wake words are swapped so an answer can never wake a speaker.
export function toSpeech(text, wakeWords = []) {
  let s = String(text).normalize('NFKC')
    .replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/<[a-z/!][^>\n]{0,200}>/gi, ' ')
    .replace(/!?\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/`([^`\n]*)`/g, (_, c) => PLAIN_CODE.test(c) || NAME_IN_CODE.test(c) ? c : ` \u0001${c}\u0001 `)
    .split('\n').filter(l => !/^\s*\|/.test(l) && !/^\s*[-=_*─━]{3,}\s*$/.test(l))
    .map(l => l.replace(/^\s*(?:#{1,6}|>|[-*•·]|\d+[.)])\s+/, '').trim()).filter(Boolean)
    .map(l => /[.!?:;,]$/.test(l) ? l : `${l}.`).join(' ');
  for (const [re, to] of PRIVATE) s = s.replace(re, to);
  for (const [re, to] of PATHS) s = s.replace(re, to);
  s = s.replace(/\u0001[^\u0001]*\u0001/g, c => /\ba file\b/.test(c) ? ' a file ' : /something private/.test(c) ? ' something private ' : ' some code ');
  for (const w of wakeWords) s = s.replace(new RegExp(`\\b${w.replace(/[^\w ]/g, '')}(?='?s?\\b)`, 'gi'), /^computer$/i.test(w) ? 'PC' : 'speaker');
  return s.replace(/[*_#~|\\{}[\]<>^=\u0001]+/g, ' ').replace(/\p{Extended_Pictographic}|[\u2500-\u25ff\u2190-\u21ff]/gu, ' ')
    .replace(/\s*[—–]\s*/g, ', ').replace(/(\b(?:a file|some code|a link|an ID)\b)(?:[ ,]+(?:and )?\1)+/g, '$1')
    .replace(/\(\s*\)/g, ' ').replace(/\s+([.,;:!?])/g, '$1').replace(/([.!?])[.:;,]+/g, '$1').replace(/\s+/g, ' ').trim();
}

// One short word that tells a request apart: a name, else the longest word that is not only grammar or an errand. It has to stand both in what
// the user said and in what is left of that after cleaning. taken: words of the user's other requests. telling: false when it is only an errand, like "check"
const GRAMMAR = new Set(`a about after again all also am an and any anything are as at back be because been before being but by can could did do does doing done down each every
for from get give go going got had has have he her here him his how i if in into is it its just let like many maybe me more most much my need next no not now of off ok okay on one
only or other our out over please she should so some something still such tell than that the their them then there these they thing things this those through to today tomorrow too
under until up us very want was we well were what when where whether which while who why will with would yes yesterday yet you your i'm i'll i'd i've it's that's what's don't
doesn't didn't isn't let's can't won't there's really actually think know sure thanks thank session sessions two three four five first second last`.split(/\s+/));
const ERRANDS = new Set(`add answer ask bring build call carry change check clean close commit compare continue copy create delete describe explain find finish fix improve investigate keep
list look make merge move open play prepare push put read remove rename repeat restart run say search send set show start stop summarize take test try turn update use wait work working write`.split(/\s+/));
export function keyword(said, clean, taken = []) {
  const own = new Set(String(said).toLowerCase().match(/[\p{L}\p{N}'-]+/gu)), used = new Set(taken.map(w => w.toLowerCase()));
  const all = [...clean.matchAll(/\p{L}[\p{L}\p{N}'-]*/gu)].map(([w], i) => ({ w: w.replace(/(?:'s|['-]+)$/i, ''), i, raw: w })).filter(({ w, raw }) => w.length > 1 && w.length <= 12 && own.has(raw.toLowerCase()));
  const starts = new Set([...clean.matchAll(/(?:^|[.!?]\s+)(\p{L}[\p{L}\p{N}'-]*)/gu)].map(m => m[1])), low = x => x.w.toLowerCase();
  const says = all.filter(x => x.w.length > 2 && !GRAMMAR.has(low(x)) && !ERRANDS.has(low(x))), errands = all.filter(x => ERRANDS.has(low(x)));
  const rank = x => (used.has(low(x)) ? 0 : 1000) + (starts.has(x.raw) ? -20 : /^\p{Lu}/u.test(x.w) ? 100 : 0) + x.w.length;      // the first word is mostly what to do, and has its capital from there
  const best = list => list.reduce((a, b) => !a || rank(b) > rank(a) ? b : a, null);
  const word = best(says) || best(errands) || all.reduce((a, b) => !a || b.w.length > a.w.length ? b : a, null);
  return { word: !word ? '' : starts.has(word.raw) && !/^\p{Lu}{2}/u.test(word.w) ? word.w.toLowerCase() : word.w, telling: says.length > 0 };
}

// Whole sentences up to `max` characters; one very long sentence is cut at a comma, or at a word
export function parts(text, max = 600) {
  const out = [];
  let cur = '';
  for (let s of text.match(/.+?(?:[.!?]+["')\]]*(?=\s|$)|$)\s*/gs) || []) {
    while (s.trimEnd().length > max) { const at = Math.max(...[', ', '; ', ': '].map(x => s.lastIndexOf(x, max - 1) + 1)), cut = at > max / 2 ? at : s.lastIndexOf(' ', max); const n = cut > 0 ? cut : max; if (cur) { out.push(cur.trim()); cur = ''; } out.push(s.slice(0, n).trim()); s = s.slice(n); }
    if (cur && cur.length + s.trimEnd().length > max) { out.push(cur.trim()); cur = ''; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const SPOKEN = /^\W*Spoken:\W*(.+?)\s*$/gim, NEEDS = /^\W*Needs yes:(.*)$/gim;
// What Claude wants the user's yes for before it does it: voice-hook.mjs tells it to write that line
export const needs = text => ['delete', 'push', 'message'].filter(k => new RegExp(`\\b${k}`, 'i').test([...String(text).matchAll(NEEDS)].map(m => m[1]).join(' ')));
// Said before a question that does not say itself what the yes to it allows: the yes must never allow what the user has not heard
export const ALLOWS = { delete: [/\b(?:delet|remov|eras|trash)/i, 'delete something'], push: [/\b(?:push|publish|deploy|releas|merg)/i, 'push or publish something'], message: [/\b(?:send|sent|messag|mail|repl)/i, 'send something to a person'] };
// -> { body, ask, sure, full, short }: the whole answer; the question that waits for the user's yes, which comes after it; what that yes allows; both; and only its beginning
export async function answer(text, wakeWords) {
  text = String(text);
  const kinds = needs(text), asks = kinds.length > 0, line = [...text.matchAll(SPOKEN)].slice(asks ? 0 : -1).map(m => toSpeech(m[1], wakeWords)).join(' ').trim();
  let body = toSpeech(text.replace(SPOKEN, '').replace(NEEDS, ''), wakeWords), ask = asks ? line : '';
  if (!asks) body ||= line;                                           // beside a written answer that line would only say it twice
  else if (!ask) { const all = parts(body, 350); ask = all.pop() || ''; body = all.join(' '); }
  if (ask && (kinds.length > 1 || !ALLOWS[kinds[0]][0].test(ask))) ask = `This would ${kinds.map(k => ALLOWS[k][1]).join(', and ')}. ${ask}`;
  const full = `${body} ${ask}`.trim();
  return { body, ask, sure: ask ? kinds : [], full, short: parts(full, 350)[0] || '' };
}
