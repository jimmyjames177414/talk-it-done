// Would this tool call delete something, put something out where others get it, or message a person? On a spoken turn that may
// act, voice-hook.mjs holds these three back until the user has said yes to them. It knows the usual ways, not every one: a script with
// a harmless name can still do any of the three, so the rules Claude gets (spokenRules) ask for the same.
import { isReadOnlyShell } from './readonly-shell.mjs';

// Where a command can start: after a separator, a quote (bash -c "rm ..."), or a word that runs another command
const AT = String.raw`(?:^|[\n;&|({\x60]|['"](?!\s)|\b(?:sudo|xargs(?:\s+-\S+(?:\s+(?:\d+|\{\}))?)*|exec|execdir|if|while|until|then|do|else|time|nohup|nice|command|env|timeout(?:\s+-\S+)*\s+\S+)\s|\s!\s)\s*(?:\w+=(?:"[^"]*"|'[^']*'|[^\s"']*)\s+)*\\?(?:[\w.~/-]*/)?`;
// A word of the shell can have quoted parts anywhere in it, with blanks: git -c credential.helper='!f() { ...; }; f' push
const ONE = String.raw`(?:"(?:\\.|[^"\\])*"|'[^']*'|\\.|[^\s"'\\])+`;
const GIT = String.raw`${AT}git(?:\s+(?:(?:-[Cc]|--(?:git-dir|work-tree|namespace|config-env|attr-source))\s+${ONE}|-{1,2}[\w-]+(?:=${ONE})?))*\s+`, GH = String.raw`${AT}gh(?:\s+(?:-R|--repo)[\s=]\S+)*\s+`;
const re = (s, flags = '') => new RegExp(s, flags);
const SHELL = [
  ['delete', re(`${AT}(?:rmdir|unlink|shred|truncate)\\s`), re(String.raw`${AT}(?:find|bfs)\s[^\n;|]*\s-delete\b`),
    re(`${GIT}(?:clean|rm(?!\\s+(?:-\\S+\\s+)*--cached)|restore(?!\\s+(?:--staged|-S)\\s)|reset\\s[^\\n;|&]*--hard|checkout\\s+(?:-f|--force|--|\\.)|stash\\s+(?:drop|clear)|branch\\s[^\\n;|&]*(?:-[dD]\\b|--delete)|tag\\s+(?:-d|--delete)|worktree\\s+(?:remove|prune)|update-ref\\s+-d|reflog\\s+(?:expire|delete)|filter-branch)(?![\\w-])`),
    re(String.raw`${AT}(?:gh|az|gcloud|kubectl|helm|docker|podman|aws|npm|crontab|terraform)(?=\s)[^\n;|&]*(?:\s-r$|\s(?:delete|destroy|uninstall|unpublish|prune|rm|rmi|rb|purge|(?:delete|terminate|remove)-[\w-]+)(?:\s|$))`)],
  ['push', re(`${GIT}(?:push|send-pack)(?![\\w-])`), re(String.raw`${GH}(?:pr\s+(?:create|merge|ready|close|reopen|edit)|issue\s+(?:create|close|reopen|edit)|release\s+(?:create|edit|upload)|workflow\s+run|repo\s+(?:create|edit|rename|archive)|gist\s+create)\b`),
    re(String.raw`${GH}api\s[^\n]*(?:-X\s*|--method[ =])['"]?(?:POST|PUT|PATCH)\b`), re(String.raw`${GH}api\s(?![^\n;|]*(?:graphql|(?:-X\s*|--method[ =])['"]?GET))[^\n;|]*\s(?:-[fF]|--(?:raw-)?field|--input)\b`), re(String.raw`${GH}api\s+graphql\s[^\n]*\bmutation\b`), re(String.raw`${AT}(?:(?:npm|pnpm|yarn|cargo)\s+publish|twine\s+upload|(?:docker|podman)\s+push|terraform\s+apply|kubectl\s+(?:apply|rollout|scale)|helm\s+(?:install|upgrade))\b`),
    re(String.raw`${AT}az\s[^\n;|&]*\s(?:create|update|run|queue|set-vote|start|restart|stop)(?:\s|$)`),
    // Tools that put a site or a program out, and a script of the project that is called like it
    re(String.raw`${AT}(?:(?:npx|bunx|pnpx|pnpm\s+dlx|yarn\s+dlx)\s+(?:-\S+\s+)*)?(?:(?:firebase|netlify|wrangler|flyctl|fly|eas|serverless|sls|cdk|gcloud|railway|amplify|supabase|sam|copilot)(?:@\S+)?\s(?:[^\n;|&]*\s)?(?:deploy|publish|submit|up)(?![\w-])|pulumi\s+up\b|surge(?:@\S+)?(?=\s|$)|vercel(?:@\S+)?(?!\S|\s+(?:ls|list|logs|inspect|whoami|env\s+(?:ls|pull)|dev|build|pull|link|login|help|--help|--version|-[hv])(?:\s|$)))`),
    re(String.raw`${AT}(?:(?:npm|pnpm|yarn|bun)\s+(?:run(?:-script)?\s+)?|make\s+)(?:-\S+\s+)*(?:[\w.-]+:)*(?:deploy|publish|release)(?![\w.]|-notes)`),
    // Files to another computer: what is named last is there. And words to a web address that is not this PC
    re(String.raw`${AT}(?:scp|rsync)\s(?:[^\n;|&]*\s)?["']?(?:rsync://|(?:[\w.-]+@)?[\w.-]{2,}:)[^\s;|&]*\s*(?:$|[\n;|&])`), re(String.raw`${AT}(?:aws\s+s3\s+(?:cp|sync|mv)|gsutil\s+(?:-\S+\s+)*(?:cp|rsync|mv))\s[^\n;|&]*\s["']?(?:s3|gs)://[^\s;|&]*\s*(?:-|$|[\n;|&])`),
    re(String.raw`${AT}curl(?=\s)(?![^\n]*https?://(?:localhost|127\.0\.0\.1|\[::1\]|hooks\.slack\.com)(?:[:/\s"']|$))(?=[^\n]*\s(?:(?:-X\s*|--request[ =])["']?(?:POST|PUT|PATCH)\b|(?:-[dFT]|--(?:data|form|json|upload-file)[\w-]*)(?:[\s=@"']|$)))`), re(String.raw`${AT}wget(?=\s)(?=[^\n]*\s--(?:post-(?:data|file)|method[ =]["']?(?:POST|PUT|PATCH)))`)],
  ['message', re(String.raw`${GH}(?:pr|issue)\s+(?:comment|review)\b`), re(`${AT}(?:mail|mailx|sendmail|mutt|msmtp)\\s`),
    re(String.raw`${AT}(?:(?:node|python3?|bash|sh)\s+(?:-\S+\s+)*["']?)?(?:[\w.~$/-]*/)?(?:(?:[\w-]*[-_])?(?:send|post|reply)|(?:send|reply)[-_](?!test)[\w-]*|post[-_](?:message|comment|reply|note|teams|chat)[\w-]*)\.(?:m?js|py|sh|ps1)\b`, 'i'), /hooks\.slack\.com|chat\.postMessage|webhook\.office|graph\.microsoft\.com\S*\/(?:messages|sendMail|reply)/i],
];
// The same in a program's words
const CODE = [/\b(?:drop\s+(?:table|database|schema|index|view|column)|delete\s+from|truncate\s+table)\b/i,
  /\b(?:rmSync|unlinkSync|rmdirSync|rmtree|Remove-Item|Clear-RecycleBin)\b|\bos\.(?:remove|unlink|rmdir)\(|\bfs(?:\.promises)?\.(?:rm|unlink|rmdir)\(|\.unlink\(|\b(?:cmd(?:\.exe)?\s+\/c|&&)\s+(?:del|rd)\s/i,
  /(?:-X\s*|--request[ =]|method:\s*)['"]?DELETE\b/i];
// rm of its own scratch files is what every task does. Everything named has to be plainly under /tmp
const RM = re(String.raw`${AT}rm(?:\s+|$)([^\n;&|)\x60]*)`, 'g');
const scratch = args => { const what = args.split(/\s+/).filter(a => a && !a.startsWith('-')); return what.length > 0 && what.every(a => /^["']?\/tmp\/[\w.@+-]+(?:\/[\w./@+*?-]*)?["']?$/.test(a) && !a.includes('..')); };
// All the kinds in it: a yes to one of them is not a yes to the rest
const words = text => {
  const c = text.replace(/\\\n/g, ' ').split('\n').map(l => l.trim()).filter(Boolean).join('\n').replace(/[ \t]+/g, ' ').replace(/ ?(?:\d|&)?>>? ?(?:&\d|\/dev\/null\b)/g, ' ');       // long runs of nothing would make the patterns slow
  return [...([...c.matchAll(RM)].some(m => !scratch(m[1])) ? ['delete'] : []), ...SHELL.filter(([, ...ways]) => ways.some(w => w.test(c))).map(([kind]) => kind)];
};
function shell(command) {
  // Text handed over with << is a file's content for cat, a program for python, more shell for bash
  const programs = [];
  const own = command.replace(/<<-?[ \t]*(['"]?)(\w+)\1([^\n]*)\n([\s\S]*?)\n[ \t]*\2(?=[\s)"']|$)/g, (all, _, __, rest, body, at) => {
    const to = command.slice(command.lastIndexOf('\n', at) + 1, at).split(/[;&|(]/).at(-1);
    if (/\b(?:ba|da|z)?sh\b|\bssh\b|wsl/.test(to)) return `${rest}\n${body}\n`;
    if (/python|node|psql|sqlite|powershell|pwsh/i.test(to)) programs.push(body);
    return `${rest}\n`;
  });
  return [...words(own), ...([own, ...programs].some(c => CODE.some(w => w.test(c))) ? ['delete'] : []), ...programs.filter(c => /subprocess|os\.system|child_process/.test(c)).flatMap(words)];
}

const word = list => re(`(?:^|_)(?:${list})(?:_|$)`);
const NAMES = [['delete', word('delete|trash|remove|destroy|purge|clear')], ['message', word('send|reply|forward|respond|comment|share|post|invite|(?:schedule|create|update)_(?:message|event)')],
  ['push', word('merge|push|publish|deploy|write|upload|upsert|(?:create|update|fork)_(?:or_update_file|branch|issue|repository|pull_request\\w*|page|record|list|canvas)')]];
// -> which of 'delete', 'push' and 'message' it does, none for most calls
export function cannotUndo(tool, input = {}, cwd = '/') {
  if (tool === 'Bash' || tool === 'PowerShell') { const c = String(input.command || ''); return isReadOnlyShell(c, cwd) ? [] : [...new Set(shell(c))]; }
  if (!tool.startsWith('mcp__')) return [];
  const [, server, name = ''] = tool.split('__');
  if (/chrome|browser|playwright/.test(server)) {               // a page's own buttons: only what the script itself says can be seen
    const code = String(input.function || input.code || input.script || '');
    if (!/\.click\(|\.submit\(|dispatchEvent|ClipboardEvent|fetch\(|XMLHttpRequest/.test(code)) return [];
    return [...(/delete|remove/i.test(code.replace(/removeEventListener|removeAttribute|removeAllRanges|classList\.remove/g, '')) ? ['delete'] : []), ...(/send|reply|post\b|publish/i.test(code) ? ['message'] : [])];
  }
  if (/drafts?$/.test(name) && !/(?:^|_)(?:send|delete)_draft$/.test(name)) return [];      // a draft goes nowhere
  const kind = NAMES.find(([, w]) => w.test(name))?.[0];
  return !kind || (kind === 'push' && /artifacts/.test(server)) ? [] : [kind];      // those pages are private to the user
}
