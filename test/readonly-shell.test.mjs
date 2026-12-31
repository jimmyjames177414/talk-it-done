import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isReadOnlyShell, isSecretPath } from '../hooks/readonly-shell.mjs';

const READS = [
  'ls -la', 'cat notes.txt', 'grep -rn "foo\\.bar" src/*.js', 'git status', 'git log --oneline -5 | head -3', 'git -C /x diff HEAD~1 --stat',
  'cd src && ls', 'find . -name "*.ts" 2>/dev/null | wc -l', "sed -n '10,20p' a.txt", 'rg -n todo src 2>&1 | tail -5', 'git branch --show-current',
  'cat a.txt; cat b.txt', "jq '.scripts' package.json", 'sort -k2 a.txt | uniq -c', 'cat .env.example', 'git stash list', 'date +%F',
  'grep -rn --include=*.ts foo src', "grep -rn foo --exclude='.*' --exclude-dir='.*' .", 'grep -rl foo .', 'cat a.txt | grep -i foo', 'grep foo package.json', 'git diff main...HEAD -- src/a.ts', 'git log -5 --format=%h',
  'rg -n foo', "rg foo -g '*.ts' src", "find . -maxdepth 2 -name '*.md' -mtime -3", 'head -20 a.txt', 'tail -n 5 a.txt', 'du -sh *', 'git show --stat HEAD', 'git rev-parse --abbrev-ref HEAD', 'git branch --contains HEAD',
  'echo -n hi', 'sort -t, -k2 -rn a.csv', 'tree -L 2 src', 'git merge-base --is-ancestor a b',
];
const NOT = [
  'rm a.txt', 'echo hi > a.txt', 'echo hi >> a.txt', 'cat a.txt | tee b.txt', 'cat $(ls)', 'cat `ls`', 'ls; rm -rf x', 'ls && npm test', 'ls & rm x', 'FOO=1 ls',
  'bash -c "ls"', 'sh x.sh', 'env', 'xargs rm', 'find . -delete', 'find . -exec rm {} +', 'find . -fprint x', 'sort -o a.txt a.txt', 'sort -ro a.txt a.txt', 'sort --out=a a',
  'sort --comp=sh a', 'uniq a b', 'git push', 'git commit -m x', 'git -c core.pager=sh log', 'git diff --output=x', 'git diff --ext-diff', 'git branch new', 'git branch -D x',
  'git grep -O vim x', 'git grep -nOless x', 'git remote -v update', 'git remote add a b', 'git stash', 'git worktree add x', 'git tag v1', 'rg --pre sh x', 'sed -i s/a/b/ x', "sed -n '1w x' a", "sed 's/a/b/e' x",
  'awk "BEGIN{system(1)}"', 'tail -f log', 'tail -nf log', 'cat .env', 'cat src/.env', 'cat .e*', 'cat ~/.ssh/id_rsa', 'cat ~/.s*/x', 'git show HEAD:.env', 'grep -r x --include=.env .', 'cat /proc/self/environ',
  'jq env', "jq '$ENV' a", 'cat <(ls)', 'ls |& cat', 'cat "$HOME/x"', 'ls\nrm x', 'ls\\\n', 'echo a > /dev/null/x', 'echo a >/dev/nullx', 'date -s 2020', 'command ls', 'cat ~/.config/talk-it-done/config.json', 'cat ~/.aws/credentials',
  'find . -rm', 'find . -fprintf x y', 'find . -unknown', 'sort --co=sh a', 'sort --compress-program=sh a', 'sort -T /x a', 'sort --files0-from=x', 'file --co -m x', 'file --compile', 'uniq -- a -b', 'uniq -c a b', 'sort -- a',
  'grep --save-config foo a.txt', 'grep --pager=sh foo a.txt', 'grep --filter=x:sh foo a.txt', 'grep -Q foo', 'grep ---x foo a.txt', 'grep -f a.txt b.txt', 'rg --hidden foo', 'rg -uu foo', 'rg -. foo', 'rg --no-ignore foo', 'rg -z foo', 'rg --pr=sh foo', "rg foo -g '.env'", "rg foo -g '.*'", "rg foo -g '*'",
  'grep -rn foo .', 'grep -rn foo src', 'grep foo src', 'grep -r foo', 'grep -r --include=*.env foo .', "grep -r --include='*' foo .", "grep -rn foo --exclude='.*' .", 'diff -r a b', 'diff a b',
  'cat ~/.c*/x.txt', 'cat */config.txt', 'cat to*', 'cat *', 'cat api/src/settings.env', 'cat ~/.config/gh/hosts.yml', 'cd ~/.config && cat x.txt', 'cd ~ && cat .config/x.txt', 'cd ~/.local && cat state/x.json', 'cd - && cat .env', 'cat ~/.cache/talk-it-done-trial/refresh', 'cat ~/.claude.json', 'cat token.json', 'cat terraform.tfstate',
  'cat ~/.local/share/talk-it-done/home-assistant/.storage/core.config_entries', 'git constructor', 'git log --show-signature', 'git log --outp=x', 'git tag -a', 'git tag -d v1', 'git branch --unset-upstream', 'git branch x --list', 'git remote show origin', 'git -C x', 'git', 'tail --fol a', 'jq -L x . a.json', "jq 'import \"a\" as a; .' b.json", 'jq --args . a', 'tree -H x', 'tree --fromfile x', 'command -v', 'head -n -f', 'cat --help-me', 'l*',
  '', '   ', '; ls', 'ls | | cat', 'node -e 1', 'python3 x', 'curl http://x', 'constructor', 'toString x', 'tree -o x', 'file -C -m x', 'printf -v x y', 'ls # rm', '! ls', 'cat a"', "cat 'a",
];
for (const c of READS) test(`reads: ${c}`, () => assert.equal(isReadOnlyShell(c), true));
test('a relative path is judged from the folder it is used in', () => {
  assert.equal(isReadOnlyShell('cat x.txt', '/home/j/.config/gh'), false); assert.equal(isReadOnlyShell('cat x.txt', '/home/j/work'), true); assert.equal(isReadOnlyShell('cat ../.config/x.txt', '/home/j/work'), false);
});
test('a link to a secret is a secret', () => {
  const dir = mkdtempSync(join(tmpdir(), 'desk-link-')); writeFileSync(join(dir, '.env'), ''); symlinkSync(join(dir, '.env'), join(dir, 'notes.txt')); writeFileSync(join(dir, 'README'), '');
  assert.equal(isReadOnlyShell('cat notes.txt', dir), false); assert.equal(isSecretPath('notes.txt', dir), true); assert.equal(isReadOnlyShell('grep x README', dir), true); assert.equal(isReadOnlyShell('grep x README', '/'), false);
});
for (const c of NOT) test(`needs a yes: ${JSON.stringify(c)}`, () => assert.equal(isReadOnlyShell(c), false));
test('secret paths', () => {
  for (const p of ['/a/.env', '.env.local', '/home/j/.claude/.credentials.json', '/x/server.pem', '/x/.ssh/config', 'process.env', '/x/api-token.txt', 'secrets.json']) assert.equal(isSecretPath(p), true, p);
  for (const p of ['/a/.env.example', '/a/env.ts', '/a/keys.md', '/a/environment.ts', '/a/tokenizer.ts', '/a/secrets-policy.md', '/a/config.ts']) assert.equal(isSecretPath(p), false, p);
});
