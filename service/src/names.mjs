// Session names a person can say, and which session a spoken name means.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DIGITS = { zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const DATE = /(\d{4})-(\d{2})-(\d{2})/;
const words = s => String(s).toLowerCase().normalize('NFKD').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean).map(w => DIGITS[w] ?? w);
const squash = s => words(s).join(''), plain = s => squash(s).replace(/sessions?$/, '') || squash(s);      // "the X session" is how people say it

// sessions -> Map(id -> spoken name), every name different. aliases: { "website": "menu-redesign" } renames by session
// name or its start.
export function spokenNames(sessions, aliases = {}) {
  const rows = sessions.map(s => {
    const alias = Object.entries(aliases).find(([, real]) => s.name === real || s.name.startsWith(real))?.[0];
    const date = DATE.exec(s.name);
    const base = alias || words(s.name.replace(DATE, ' ')).join(' ') || words(s.repo || '').join(' ') || 'session';
    return { s, base, date };
  });
  const names = new Map(), used = new Set();
  const twins = b => rows.filter(r => r.base === b);
  for (const r of rows) {
    let name = r.base;
    const same = twins(r.base);
    if (same.length > 1) {
      if (r.date) name = `${r.base} from ${MONTHS[r.date[2] - 1]} ${Number(r.date[3])}`;
      else if (new Set(same.map(t => t.s.repo)).size === same.length) name = `${r.base} in ${words(r.s.repo).join(' ')}`;
    }
    for (let n = 2, first = name; used.has(name); n++) name = `${first} ${n}`;
    used.add(name); names.set(r.s.id, name);
  }
  return names;
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] !== b[j - 1])); prev = t; }
  }
  return row[b.length];
}
const alike = (a, b) => 1 - distance(a, b) / Math.max(a.length, b.length, 1);

// Which session does this spoken name mean? { id } when exactly one, { options: [ids] } when it could be several, {} when
// none. It never guesses between two.
export function match(spoken, names) {
  const said = words(spoken).filter(w => !['the', 'my', 'session', 'sessions', 'one'].includes(w) || /^\d/.test(w));
  const q = said.join('');
  if (!q) return {};
  const all = [...names].map(([id, name]) => ({ id, tokens: words(name), flat: plain(name) }));
  const exact = all.filter(n => n.flat === q);
  if (exact.length === 1) return { id: exact[0].id };
  const holds = all.filter(n => said.every(w => n.tokens.some(t => t === w || (w.length >= 3 && t.startsWith(w)))) || (q.length >= 4 && n.flat.startsWith(q)));
  if (holds.length === 1) return { id: holds[0].id };
  if (holds.length > 1) return { options: holds.map(n => n.id) };
  const close = all.map(n => ({ id: n.id, score: alike(q, n.flat) })).filter(n => n.score >= 0.7).sort((a, b) => b.score - a.score);
  if (!close.length) return {};
  const near = close.filter(n => close[0].score - n.score < 0.15);
  return near.length === 1 ? { id: near[0].id } : { options: near.map(n => n.id) };
}

// "website what we decided" -> the session whose whole spoken name starts the text, and the rest. "nightly build to ..." with
// two of them open ("nightly build from December 28", "... 29") -> { options, rest }
export function leadingName(text, names) {
  const parts = text.trim().split(/\s+/);
  for (let n = Math.min(parts.length - 1, 8); n >= 1; n--) {
    const head = words(parts.slice(0, n).join(' ')), rest = parts.slice(n).join(' ').replace(/^session\b\s*/i, '');
    const hit = [...names].filter(([, name]) => squash(name) === head.join(''));
    if (hit.length === 1) return { id: hit[0][0], rest };
    const twins = [...names].filter(([, name]) => { const w = words(name); return head.length && head.every((h, i) => h === w[i]) && /^(?:from|in|\d+)$/.test(w[head.length] || ''); });
    if (twins.length > 1) return { options: twins.map(([id]) => id), rest };
  }
  return null;
}

export function spokenList(items, last = 'and') {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} ${last} ${items.at(-1)}`;
}
