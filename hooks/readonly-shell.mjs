// Is this shell command only reading files? Used by voice-hook.mjs on a turn that came from voice, where anything
// else needs a yes at the PC. It answers no to everything it does not fully understand: no variables, no
// substitutions, no redirects except to /dev/null, no command and no option that is not listed here.
import { realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

// Files that hold credentials. Reading one is not "just reading" on a turn whose answer is spoken aloud. This knows the
// usual names, not every secret: the speech filter is the second net.
const SECRET = new RegExp([
  String.raw`\.env(rc)?$`, String.raw`(^|[/:])\.env\.(?!example$|sample$|template$)[\w.-]+$`,
  String.raw`(^|/)\.(ssh|aws|gnupg|azure|kube|docker|config|storage)(/|$)`,
  String.raw`(^|/)\.local/(state|share)(/|$)`, String.raw`(^|/)\.cache/talk-it-done-(trial|build)(/|$)`,
  String.raw`(^|/)\.(npmrc|netrc|pgpass|git-credentials|pypirc|test-credentials)$`, String.raw`(^|/)\.(claude[\w-]*|mcp)\.json$`,
  String.raw`(^|/)\.?(credentials|secrets?)(\.\w+)?$`, String.raw`(^|/)([\w.-]*[-_.])?tokens?(\.(txt|json))?$`,
  String.raw`(^|/)id_(rsa|dsa|ecdsa|ed25519)`,
  String.raw`\.(pem|key|pfx|p12|jks|keystore|tfstate)$`,
  String.raw`(^|/)pair-code$`,
  String.raw`(^|/)environ$`,
].join('|'), 'i');
const named = p => SECRET.test(String(p).replace(/^file:\/\//, '').replace(/\/+$/, ''));
// As written, from the folder it is used in, and where a link leads
export function isSecretPath(p, dir = '/') {
  if (named(p)) return true;
  const full = resolve(dir, String(p).replace(/^~(?=\/|$)/, homedir()));
  if (named(full)) return true;
  try { return named(realpathSync(full)); } catch { return false; }
}

// Splits a command into simple commands of plain words, or returns null when it holds anything else.
// Each word is { text, glob } (glob: it has an unquoted * ? or [).
export function parse(cmd) {
  const out = [[]];
  let word = null;
  const push = () => { if (word) { out[out.length - 1].push(word); word = null; } };
  const add = (c, glob = false) => { word ??= { text: '', glob: false }; word.text += c; word.glob ||= glob; };
  for (let i = 0; i < cmd.length;) {
    const c = cmd[i], rest = cmd.slice(i);
    if (!word) {                                   // the only redirects allowed throw output away
      const m = /^(?:[12&]?>[ \t]?\/dev\/null|2>&1)(?=[\s|;&]|$)/.exec(rest);
      if (m) { i += m[0].length; continue; }
    }
    if (c === ' ' || c === '\t') { push(); i++; continue; }
    if (c === "'") {
      const end = cmd.indexOf("'", i + 1);
      if (end < 0) return null;
      add(cmd.slice(i + 1, end)); i = end + 1; continue;
    }
    if (c === '"') {
      add(''); i++;
      for (;; i++) {
        const d = cmd[i];
        if (d === undefined || d === '$' || d === '`' || d === '\n') return null;
        if (d === '"') { i++; break; }
        if (d === '\\') {
          const n = cmd[i + 1];
          if (n === undefined || n === '\n') return null;
          if ('$`"\\'.includes(n)) { add(n); i++; } else add('\\');
          continue;
        }
        add(d);
      }
      continue;
    }
    const sep = /^(?:&&|\|\||\||;)/.exec(rest);
    if (sep) {
      if (/^\|&/.test(rest)) return null;
      push(); out.push([]); i += sep[0].length; continue;
    }
    if (/[$`(){}<>&!#\\\n\r\0]/.test(c)) return null;
    add(c, '*?['.includes(c)); i++;
  }
  push();
  if (out.length > 1 && !out[out.length - 1].length) out.pop();       // a trailing ;
  return out.every(w => w.length) ? out : null;
}

// What each command may be given: flags (letters without a value), values (letters with one), long names. Options are
// checked against what is known to read, because a tool's writing options are easy to miss: `find` here is bfs, which has
// a second way to delete, and `grep` is ugrep, which can run a pager and save a config.
const O = (flags, values = '', long = '', more = {}) => ({ flags, values, long: new Set(long.split(' ')), ...more });
const SEARCH = 'regexp ignore-case line-number word-regexp count files-with-matches files-without-match only-matching invert-match fixed-strings max-count context after-context before-context color colour with-filename no-filename quiet no-messages line-regexp';
const GREP = O('cEFGhHiIlLnoPqrRsvwx', 'eABCm', `${SEARCH} recursive extended-regexp perl-regexp basic-regexp silent text include exclude exclude-dir`, { check: grep });
const DIFFS = 'stat name-only name-status numstat shortstat summary patch no-patch unified cached staged color no-color word-diff diff-filter find-renames ignore-all-space ignore-space-change ignore-blank-lines no-ext-diff no-textconv minimal patience histogram';
const LOGS = `${DIFFS} oneline graph all author since until after before grep format pretty decorate no-decorate abbrev-commit abbrev follow merges no-merges first-parent reverse max-count skip date branches tags remotes count left-right topo-order date-order`;
const GIT = {
  status: O('sbuv', '', 'short branch porcelain untracked-files ignored long show-stash ahead-behind'),
  log: O('psmcw', 'nSGLUM', LOGS, { digits: true }), show: O('psmcw', 'nSGUM', LOGS, { digits: true }),
  diff: O('pswbMCR', 'USG', DIFFS), 'rev-list': O('', 'n', LOGS), shortlog: O('snec', '', LOGS),
  blame: O('wMCles', 'L', 'date porcelain line-porcelain'), describe: O('', '', 'tags always dirty abbrev all long match exact-match'),
  'rev-parse': O('q', '', 'show-toplevel abbrev-ref short verify git-dir git-common-dir is-inside-work-tree show-prefix quiet symbolic-full-name'),
  'ls-files': O('cdmostuz', '', 'cached deleted modified others stage unmerged exclude-standard full-name error-unmatch'),
  'merge-base': O('a', '', 'all is-ancestor octopus fork-point'),
  grep: O('niIlLcwFEGPvhHopq', 'eABCm', `${SEARCH} name-only extended-regexp perl-regexp and or not all-match cached`),
  branch: O('arvl', '', 'all remotes list show-current verbose sort contains merged no-merged', { check: list }), tag: O('l', '', 'list sort', { check: list }),
  remote: O('v', '', 'verbose', { check: args => !args.length || args[0] === 'get-url' }),
  stash: O('p', '', DIFFS, { check: args => args[0] === 'list' || args[0] === 'show' }),
  worktree: O('v', '', 'porcelain verbose', { check: args => args[0] === 'list' && args.length === 1 }),
};
const names = { names: true };                             // prints names or sizes, never what is in a file
const COMMANDS = {
  cat: O('AbeEnstTuv', '', 'number number-nonblank show-all squeeze-blank'), nl: O('p', 'bdfhilnsvw'),
  head: O('qvz', 'cn', 'lines bytes quiet verbose', { digits: true }), tail: O('qvz', 'cn', 'lines bytes quiet verbose', { digits: true }),
  ls: O('aAbBcdfFgGhHiklLmnNopqQrRsStuUvxXZ1', 'IwT', 'all almost-all human-readable recursive reverse sort time color directory classify time-style group-directories-first full-time inode size ignore hide si', names),
  wc: O('clmLw', '', 'lines words bytes chars max-line-length', names), stat: O('Lft', 'c', 'format printf dereference file-system terse', names),
  du: O('abcDhHkLlmPsSx0', 'dBt', 'max-depth summarize human-readable all bytes total apparent-size threshold exclude time', names), df: O('ahHiklPT', 'Btx', 'human-readable type total inodes', names),
  file: O('bhiLN', 'F', 'brief mime mime-type mime-encoding', names), tree: O('adfilpsugDFhNQrtvxJXCn', 'LPI', 'dirsfirst noreport gitignore', names),
  cut: O('nsz', 'bcdf', 'delimiter fields characters bytes complement only-delimited output-delimiter'), tr: O('cCdst', '', 'complement delete squeeze-repeats truncate-set1'),
  sort: O('bdfghiMnrRsuVzcC', 'kt', 'numeric-sort reverse unique key field-separator human-numeric-sort version-sort ignore-case general-numeric-sort stable check'),
  uniq: O('cdDiuz', '', 'count repeated unique ignore-case', { check: args => !args.length }),          // a second file name is written to
  diff: O('abBcdeEinNpqrstTuwWy', 'CUIxF', 'brief unified context recursive ignore-all-space ignore-space-change ignore-blank-lines ignore-case side-by-side width color exclude', { check: files }), cmp: O('bls', 'in'),
  md5sum: O('bctwz', '', 'check'), sha256sum: O('bctwz', '', 'check'),
  grep: GREP, egrep: GREP, fgrep: GREP,
  rg: O('acFHiIlLnNoPqsSvwxUV', 'eABCmgtTMrjd', `${SEARCH} glob iglob type type-not smart-case no-line-number files max-depth multiline no-heading heading json sort stats trim pcre2 replace max-columns vimgrep column`, { check: rg }),
  jq: O('rcnsSMCej', '', 'raw-output compact-output slurp sort-keys null-input tab exit-status color-output monochrome-output join-output', { check: args => !args.some(a => /env|input_filename|\b(import|include)\b/i.test(a)) }),
  find: O('', '', '', { alone: /^-(i?name|i?path|i?wholename|i?regex|regextype|type|maxdepth|mindepth|[amc]time|[amc]min|newer|size|not|o|or|a|and|print0?|printf|ls|empty|prune|perm|user|group|true|false|L|P|H|daystart|executable|readable|xdev|mount|\d+[a-zA-Z]?)$/, names: true }),
  sed: O('n', '', '', { check: args => /^\d+(,(\d+|\$))?p$/.test(args[0] || ''), must: ['-n'] }),
  pwd: O('LP'), echo: O('neE', '', '', { any: true }), printf: O('', '', '', { any: true, check: args => !/^-/.test(args[0] || '') }), basename: O('az', 's'), dirname: O('z'),
  realpath: O('emLPqsz'), readlink: O('femnqsvz'), which: O('a'), true: O(''), cd: O('', '', '', { check: args => args.length <= 1 }),
  date: O('uRI', '', 'iso-8601 utc rfc-3339', { check: args => args.every(a => a.startsWith('+')) }), command: O('v', '', '', { check: args => args.length === 1, must: ['-v'] }),
};
function list(args, opts) { return !args.length || opts.some(o => ['--contains', '--merged', '--no-merged'].includes(o.name)); }   // a name here would make a branch

// A search that prints lines must not be able to walk into hidden files, or into a kind of file that holds secrets
const kind = v => /^[^./][^/]*\.\w+$/.test(v) && !/[*?[\]{}]/.test(v.slice(v.lastIndexOf('.'))) && !named(v.replace(/[*?[\]{}]/g, 'x'));
const quietly = opts => opts.some(o => ['-l', '-L', '-c', '-q', '--files-with-matches', '--files-without-match', '--count', '--quiet', '--files'].includes(o.name));
export const safeGlob = v => v.startsWith('!') || kind(v.replace(/^(\*\*\/)+/, ''));
const what = (p, dir) => { try { return statSync(resolve(dir, p)).isFile() ? 'file' : 'folder'; } catch { return ''; } };
function files(args, opts, dir) { return args.every(a => a === '-' || what(a, dir) === 'file' || (!what(a, dir) && kind(a.split('/').pop()))); }
function grep(args, opts, dir) {                           // given a folder, ugrep reads the files in it even without -r
  const has = (...names) => opts.some(o => names.includes(o.name)), of = name => opts.filter(o => o.name === name).map(o => o.value), include = of('--include');
  const where = has('-e', '--regexp') ? args : args.slice(1);
  if (quietly(opts) || (where.length ? files(where, opts, dir) : !has('-r', '-R', '--recursive'))) return true;
  return include.length ? include.every(kind) : of('--exclude').includes('.*') && of('--exclude-dir').includes('.*');
}
function rg(args, opts) {                                  // leaves hidden and ignored files out unless told otherwise
  return quietly(opts) || opts.filter(o => ['-g', '--glob', '--iglob'].includes(o.name)).every(o => safeGlob(o.value || ''));
}

// The options and the rest, or null when one of them is not on the command's list
function split(words, spec, dashes) {
  const opts = [], args = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!/^-./.test(w)) { args.push(w); continue; }
    if (spec.any) { if (!/^-[neE]+$/.test(w)) args.push(w); continue; }
    if (w === '--') { if (!dashes) return null; args.push(...words.slice(i + 1)); break; }
    if (spec.alone) { if (!spec.alone.test(w)) return null; opts.push({ name: w }); continue; }
    if (w.startsWith('--')) {
      const [, name, value] = /^--([^=]+)(?:=(.*))?$/s.exec(w) || [];
      if (!name || !spec.long.has(name)) return null;       // a shortened name is not on the list either
      opts.push({ name: `--${name}`, value }); continue;
    }
    if (spec.digits && /^-\d+$/.test(w)) continue;
    for (let n = 1; n < w.length; n++) {
      if (spec.flags.includes(w[n])) { opts.push({ name: `-${w[n]}` }); continue; }
      if (!spec.values.includes(w[n])) return null;
      const value = w.slice(n + 1) || words[i + 1];
      if (value === undefined || (!w.slice(n + 1) && value.startsWith('-'))) return null;
      if (spec.digits && w[n] === 'n' && !/^[+-]?\d/.test(value)) return null;
      if (!w.slice(n + 1)) i++;
      opts.push({ name: `-${w[n]}`, value }); break;
    }
  }
  return { opts, args };
}
function allowed(name, words, dir) {
  let spec = Object.hasOwn(COMMANDS, name) && COMMANDS[name], dashes = false;
  if (name === 'git') {
    let i = 0;
    while (words[i]?.startsWith('-')) if (words[i] === '-C') i += 2; else if (words[i] === '--no-pager') i++; else return null;   // -c and --exec-path run programs
    spec = Object.hasOwn(GIT, words[i] ?? '') && GIT[words[i]]; words = words.slice(i + 1); dashes = true;
  }
  const got = spec && split(words, spec, dashes);
  if (!got || (spec.must || []).some(m => !got.opts.some(o => o.name === m)) || (spec.check && !spec.check(got.args, got.opts, dir))) return null;
  return { ...got, spec };
}

// cwd: the folder the command starts in
export function isReadOnlyShell(cmd, cwd = '/') {
  if (typeof cmd !== 'string' || !cmd.trim() || cmd.length > 4000) return false;
  const commands = parse(cmd.trim());
  if (!commands) return false;
  let dir = cwd;
  return commands.every(([first, ...words]) => {
    const got = !first.glob && allowed(first.text, words.map(w => w.text), dir);
    if (!got) return false;
    for (const w of words) {
      if (w.glob && (/[*?[].*\/|(^|\/)\.[^/]*[*?[]/.test(w.text) || /^-(?!-[\w-]+=)/.test(w.text) || !(got.spec.names || kind(w.text.split('/').pop())))) return false;   // t* could be tokens.txt
      if (isSecretPath(w.text, dir) || /[=:]/.test(w.text) && w.text.split(/[=:]/).slice(1).some(v => v && isSecretPath(v, dir))) return false;
    }
    if (got.opts.some(o => o.value && isSecretPath(o.value, dir))) return false;
    if (first.text === 'cd') dir = got.args[0] === '-' ? '/' : resolve(dir, (got.args[0] ?? '~').replace(/^~(?=\/|$)/, homedir()));
    return !isSecretPath(dir);
  });
}
// Made of commands that can only read, but given a way of reading that is not on the lists: worth trying another way
export const readsOtherwise = cmd => typeof cmd === 'string' && !!parse(cmd.trim())?.every(([w]) => Object.hasOwn(COMMANDS, w.text));
