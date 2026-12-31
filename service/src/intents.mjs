// What did the user ask for? Only a few fixed phrasings are commands; everything else is a prompt for Claude, word for word.
// Alexa rewrites what it puts on a list: "last" became "list", and "what are you working on" became "what you are working on".
// Some satellites leave the wake word in the text. Without a comma it could be the first word of a request ("computer vision
// tests"), so then it only goes when a command follows.
const WAKE = /^(?:computer|alexa|echo|amazon|ziggy|(?:hey|okay|ok) (?:nabu|jarvis))/i;
const strip = t => t.trim().replace(/[.?!,\s]+$/, '');
const DAY = '(today|yesterday|sunday|monday|tuesday|wednesday|thursday|friday|saturday)', PART = '(morning|midday|noon|night|evening)';
const VIDEO = new RegExp(`^(?:play|show|watch)(?: me)?(?: the| my)?(?: last| latest| new| newest)*(?: ${DAY}(?:'?s)?)?(?: ${PART}(?:'?s)?)? video(?: again| now)?(?: (?:from|of) (?:last )?${DAY}(?: ${PART})?)?$`);
const PAGE = new RegExp(`^(?:show|open|play)(?: me)?(?: my| the| all)*(?: (old|older|past|earlier|previous)| ${DAY}(?:'?s)?(?: ${PART}(?:'?s)?)?)? videos(?: page| list)?(?: (?:from|of) (?:(?:the )?(past|last|other|earlier)(?: few)? days|(?:last )?${DAY}))?$`);
const RULES = [
  ['nothing', /^(?:never ?mind|forget it|nothing|cancel that|no thanks?|thank you|thanks)$/],
  ['list', /^(?:what|which|how many)(?: claude)? sessions(?: are(?: you)?| do (?:i|you|we) have)?(?: (?:there|running|active|open|live|currently|right now|now))*$/],
  ['list', /^list(?: my| the| all)*(?: claude| running| open)* sessions$|^what(?:'s| is) running$/],
  ['missed', /^(?:so |and )?(?:what (?:did|have) i miss(?:ed)?|what'd i miss|what i missed|(?:did|have) i miss(?:ed)? (?:anything|something)|catch me up)(?: (?:today|so far|meanwhile|while i was (?:away|gone|out|asleep)|since (?:then|last time|i left)))?$/],
  ['status', /^(?:what are you|what you are|what you're|what is it|what's it|what it is)(?: currently| now)? (?:working on|doing|up to)(?: right now| now)?$|^(?:what's|what is) (?:the |your )?(?:status|progress)$|^status$|^how(?:'s| is) it going$/],
  ['full', /^(?:read |give |tell )?(?:me )?(?:the |your )?(?:full|whole|entire|complete) (?:response|answer|reply|message|thing)$|^(?:continue|keep|carry on|go on) reading$|^(?:read )?(?:me )?(?:some )?more$|^read on$|^(?:the )?next part$/],
  ['read', /^(?:read|repeat|tell|give)(?: me| back)* (?:your|the|that|its)(?: (?:last|latest|previous|list))? (?:response|answer|reply|message)(?: again)?$|^read (?:your |the )?(?:last|list) (?:response|answer|reply|message)$|^what did (?:you|it) say$|^(?:repeat|say) that(?: again)?$/],
  ['stop', /^(?:stop|cancel|abort|interrupt|halt)(?: (?:it|that|this|the|your|current|running|task|work|working|session|video|playing|now|please|what you're doing))*$/],
];

// The user takes it back: "... oh no, never mind". It counts at the end of what the user said, and only as a thought of its own, after a stop
// or a word like "no" or "wait". In doubt it is not one: the session gets the words and can judge, and "Draft the mail. Don't send it."
// is a request. -> { rest, last, firm }: what the user said before it, '' for nothing; last: the user named the request before; firm: it can only mean a request. Or null
const FIRM = "disregard(?: (?:that|this|it|everything|all (?:of )?(?:that|this)))?|scratch (?:that|this|it|all (?:of )?that)|strike that|i take (?:that|it) back|forget (?:that )?(?:i (?:said|asked)(?: (?:that|it|anything))?|what i (?:just )?said)";
const BACK = `${FIRM}|never ?mind(?: (?:that|this|it|about (?:that|this|it)))?|forget (?:it|that|this|about (?:it|that))|i(?:'ve| have)? changed my mind|(?:that|this) (?:wasn't|was not) (?:meant )?for you|i(?: wasn't| was not|'m not| am not) talking to you`;
const SOFT = "cancel (?:that|this|it|everything)|(?:don't|do not) (?:send|submit|do) (?:that|this|it|anything)|ignore (?:that|this|it)|skip (?:that|it)";      // these can be about a thing too
const TURNS = 'no|nope|nah|oh+|wait|actually|sorry|u+h+m*|u+m+|you know what|on second thoughts?', FILL = `${TURNS}|h+m+|e+r+m*|a+h+|well|okay|ok|hey|yeah|just|please|stop`;
const LAST = /^(?:disregard|never ?mind|scratch|forget|ignore|cancel|take back) (?:about )?(?:(?:that|the|my|this) (?:very )?last(?: (?:one|request|message|thing|prompt|question))?|(?:that|my|this) (?:request|message|prompt|question))(?: i (?:said|sent|asked))?$/;
const AFTER = /[\s,.;:!?\u2026\u2013\u2014-]+$|[\s,.;:!?\u2026\u2013\u2014-]+(?:thanks?|thank you|sorry|please|okay|ok|computer|claude|then|for now|all good|that's (?:all|fine|okay)|it's (?:fine|okay|all good)|i(?:'ve)? got it|i found it|i figured it out|i'll do it(?: myself)?)$/;
const enders = words => new RegExp(`^(.*?)((?:[\\s,.;:!?\\u2026\\u2013\\u2014-]|\\b(?:${FILL})\\b)*)(?:${words})$`, 's');
const BACKS = enders(BACK), SOFTS = enders(SOFT), FIRMS = new RegExp(`(?:^|[^a-z])(?:${FIRM})$`), ROUND = new RegExp(`\\b(?:${TURNS})\\b`), FILLED = new RegExp(`(?:[\\s,.;:!?\\u2026\\u2013\\u2014-]|\\b(?:${FILL})\\b)+`, 'g');
export function takenBack(said) {
  const from = String(said).trim().replace(/’/g, "'"), begin = WAKE.exec(from)?.[0].length || 0;
  let words = from.slice(begin).replace(/^[\s,.!:]+/, ''), low = words.toLowerCase(), found = null, firm = false;
  const alone = low.replace(new RegExp(`^${FILLED.source}`), '').replace(AFTER, '');
  if (LAST.test(alone)) return { rest: '', last: true, firm: true };
  for (;;) {                                         // "Never mind. Disregard that. Sorry."
    let end = low, cut; while ((cut = end.replace(AFTER, '')) !== end) end = cut;
    const hard = BACKS.exec(end), m = hard || SOFTS.exec(end);
    if (!m) break;
    const [, head, turn] = m, stop = /[.!?;\u2026]/.test(turn), sentence = head.split(/[.!?]\s+/).at(-1);
    if (head) {
      if (!/\S/.test(turn)) break;                   // "tell them never mind", "the word disregard"
      if (!stop && (/^(?:.*\b)?(?:if|when|whenever|unless|until|once|otherwise|in case|words?|phrase|says?|said|saying)\b/.test(sentence) || /\b(?:tell|ask|answer|write|text|message|email|reply)(?: \S+){0,3}$/.test(sentence))) break;
      if (!hard && (!ROUND.test(turn) || /\b(?:e?mails?|messages?|drafts?|repl(?:y|ies)|write|text|post|comments?|letter|send|answer)\b/.test(head))) break;
    } else if (!hard && /(?:cancel|ignore|skip) it$|everything$/.test(end)) break;      // a command, or a request, on its own
    found = head; firm ||= FIRMS.test(end); words = words.slice(0, head.length); low = low.slice(0, head.length);
    if (!head) break;
  }
  if (found === null) return null;
  const rest = words.replace(/[\s,;:\u2026\u2013\u2014-]+$/, '');
  return { rest: rest.toLowerCase().replace(FILLED, '') ? rest : '', last: false, firm };
}

// What can be said to a video that is open. -> { what, seconds }, or null
const NUMBER = { a: 1, one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, sixty: 60 };
export function steers(said) {
  const t = strip(String(said)).toLowerCase().replace(WAKE, '').replace(/^[,.!\s]+/, '').replace(/^(?:please|okay|ok)[, ]+/, '').replace(/[, ]+please$/, '').replace(/ (?:the|that|this) video$| it$/, '').replace(/[-,]/g, ' ').trim();
  if (/^(?:stop|close|exit|quit|end|cancel)$/.test(t)) return { what: 'stop' };
  if (/^(?:pause|hold on|wait|freeze)$/.test(t)) return { what: 'pause' };
  if (/^(?:play|resume|continue|unpause|go on|keep going|keep playing|carry on)$/.test(t)) return { what: 'play' };
  if (/^(?:start over|start again|restart|replay|from the (?:start|beginning)|(?:go )?back to the (?:start|beginning)|play (?:it )?again)$/.test(t)) return { what: 'over' };
  const m = /^(rewind|(?:go |skip |jump |back )?back(?:wards?)?|back up|(?:fast )?forwards?|ff|skip(?: ahead| forwards?)?|(?:go|jump) (?:ahead|forwards?))(?: (?:by |for )?(\w+)(?: more)? (second|minute)s?)?$/.exec(t);
  if (!m) return null;
  const n = m[2] ? Number(m[2]) || NUMBER[m[2]] : 0;
  return m[2] && !n ? null : { what: /rewind|back/.test(m[1]) ? 'back' : 'ahead', seconds: n ? n * (m[3] === 'minute' ? 60 : 1) : 15 };
}

// -> { kind, name?, text? }. `name` still has to match a session; `sure` false means: only when it does, else a prompt.
export function parse(said) {
  const wake = WAKE.exec(said.trim())?.[0], rest = wake && said.trim().slice(wake.length);
  if (rest && /^[,.!:]\s*\S/.test(rest)) return read(rest.replace(/^[,.!:]\s*/, ''));
  if (rest && /^\s+\S/.test(rest)) { const c = read(rest); if (c.kind !== 'prompt') return c; }
  return read(said);
}
function read(said) {
  const text = strip(String(said)).replace(/^(?:please |hey |okay |ok )+/i, '')
    .replace(/^(?:ask|tell) (?:talk ?it ?done|claude)[, ]+(?:to |that )?/i, '').replace(/^talk ?it ?done[, ]+/i, '');
  // As a command it is matched without the "uh" somebody thinks with, and without what speech to text makes of the pause
  const t = text.toLowerCase().replace(/’/g, "'").replace(/[.?!,;]+(?= )/g, '').replace(/(^| )(?:u+h+m*|u+m+|e+r+m*|h+m+|o+h+|a+h+)(?= |$)/g, '').trim().replace(/ please$/, '');
  for (const [kind, re] of RULES) if (re.test(t)) return { kind };
  let m;
  const when = t.replace(/\blast (night|evening)\b/, 'yesterday $1').replace(/\bthis (morning|noon|midday|evening)\b/, 'today $1').replace(/\btonight\b/, 'today night');
  if ((m = VIDEO.exec(when))) { const part = m[2] || m[4]; return { kind: 'video', day: m[1] || m[3], part: { noon: 'midday', evening: 'night' }[part] || part }; }
  // Pages of the Show's screen
  if (/^(?:show|open)(?: me)?(?: my| the| all)* (?:sessions(?: page| list)?|session (?:page|list))$/.test(t)) return { kind: 'page', page: 'sessions' };
  if ((m = PAGE.exec(when))) return { kind: 'page', page: m[1] || m[4] || ![undefined, 'today'].includes(m[2] || m[5]) ? 'past' : 'today' };
  if ((m = /^switch(?: over)? to (.+)$/.exec(t))) return { kind: 'select', name: m[1], sure: true };
  if ((m = /^(?:select|use|pick|choose|go to|move to|change to) (.+)$/.exec(t))) return { kind: 'select', name: m[1], sure: / session$/.test(m[1]), text };
  if ((m = /^(?:resume|reopen|re-open|bring back) (.+)$/.exec(t))) return { kind: 'resume', name: m[1], sure: / session$/.test(m[1]), text };
  if ((m = /^what(?:'s| is) (?:the )?(.+?)(?: session)? (?:working on|doing|up to)(?: right now| now)?$/.exec(t))) return { kind: 'status', name: m[1], sure: false, text };
  if ((m = /^what (.+?)(?: session)? is (?:working on|doing|up to)(?: right now| now)?$/.exec(t))) return { kind: 'status', name: m[1], sure: false, text };
  if ((m = /^(?:ask|tell) (?:the |my )?(.+)$/i.exec(text))) return { kind: 'ask', rest: m[1], text };
  return { kind: 'prompt', text };
}
