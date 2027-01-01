// Everything Talk It Done reads that is not part of it: the table in docs/what-it-needs.md, as doctor checks it. test/reads.test.mjs keeps
// the two the same. voice: needed to speak to a session, not to look at them in a browser. typing: needed to type or talk to one there as well. echo: only when you speak to a device. there: true, or false. says: what doctor writes when it is there; without: what is not there for the user when it is not.
import { existsSync, readFileSync } from 'node:fs';
import { CLAUDE_USE, MY_DAY, faults, readMyDay } from '../service/src/my-day.mjs';
import { PAUSES } from '../service/src/media.mjs';
import { cowFilms, films } from '../service/src/scenes.mjs';
import { createSessions } from '../service/src/sessions.mjs';
import { shelf } from '../service/src/videos.mjs';
import { CONFIG, HOME, SCREEN, SHOW, SPEECH_UNITS, answersQuestions, hookProblem, readSettings, settingsOf, tilde, unitFile, which } from './lib.mjs';

const json = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
export const READS = [
  { data: 'Your Claude Code sessions', needed: true, file: '`~/.claude/sessions/*.json` and the transcripts in `~/.claude/projects`', fills: 'Claude Code itself', without: 'nothing works',
    look: () => { const l = createSessions({ home: HOME }).list(); return l.fresh && `${l.sessions.length} running`; } },
  { data: 'The way into a session', needed: true, voice: true, typing: true, file: 'the socket each session names in that file', fills: 'Claude Code itself', without: 'you see and hear what a session does, and no request reaches it',
    look: () => { const s = createSessions({ home: HOME }), { fresh, sessions: l } = s.list(); return fresh && !l.length ? 'no session is open now, so there is nothing to look at' : l.some(x => s.entry(x)?.messagingSocketPath) && 'open'; } },
  { data: 'The guard hook', needed: true, voice: true, typing: true, file: 'seven entries in `~/.claude/settings.json`', fills: '`scripts/install`', without: 'status only: nothing is ever sent to a session without it',
    look: () => { try { return !hookProblem(readSettings(settingsOf('.claude'))) && 'in place'; } catch { return false; } } },
  { data: 'The hook for questions', needed: false, file: 'one entry in `~/.claude/settings.json`', fills: '`scripts/install`', without: 'a question with choices can be answered at the PC only',
    look: () => { try { return answersQuestions(readSettings(settingsOf('.claude'))) && 'in place'; } catch { return false; } } },
  { data: 'Secret, broker login, settings', needed: true, file: '`~/.config/talk-it-done/config.json`', fills: '`scripts/install`, then `scripts/settings`', without: 'the service does not start',
    look: () => !!json(CONFIG)?.secret && 'made' },
  { data: 'Home Assistant with a Mosquitto broker', needed: true, voice: true, echo: true, file: 'its address, `mqtt.url` in `config.json`', fills: '`scripts/home-assistant`, or your own', without: 'no Echo, no phone and no headset: your sessions stand in a browser (`scripts/screen`), there you type or talk to them, and it calls you',
    look: () => json(CONFIG)?.mqtt?.url },
  { data: 'Speech to text, text to speech', needed: false, file: 'two programs on this PC', fills: '`scripts/speech`', without: 'you cannot talk on the page in the browser, only type, and an Echo without Alexa neither hears nor speaks',
    look: () => SPEECH_UNITS.every(u => existsSync(unitFile(u))) && 'installed' },
  { data: 'The address of your Echo Show', needed: false, file: '`~/.config/talk-it-done/show.json` and `screen.json`', fills: '`scripts/show --address`', without: 'no Show: `scripts/screen` has its page in a browser on this PC',
    look: () => json(SHOW)?.address && `${json(SHOW).address}${json(SCREEN)?.browser ? ', and its page is in the browser' : existsSync(SCREEN) ? ', with its screen' : ', voice only'}` },
  { data: 'Your day in numbers', needed: false, file: '`~/.config/talk-it-done/my-day.json` ([docs/my-day.md](docs/my-day.md))', fills: 'any program of yours, or you', without: 'the home page has the time and your sessions, and no numbers',
    look: () => { const { data, at, problem } = readMyDay(MY_DAY); if (problem) return problem === 'missing' ? false : `${tilde(MY_DAY)} is ${problem}, so it shows nothing`; const f = faults(data); return f.length ? `with ${f.length === 1 ? 'a fault' : 'faults'}: ${f.join('; ')}` : `from ${new Date(at).toLocaleString('sv').slice(0, 16)}${Date.now() - at > 86_400_000 ? ', older than a day, so it is not shown' : ''}`; } },
  { data: 'How much of your Claude plan is used', needed: false, file: '`~/.local/state/talk-it-done/claude-use.json`', fills: '`scripts/claude-use`, as your status line', without: 'the home page has no "Claude use"',
    look: () => typeof json(CLAUDE_USE)?.percent === 'number' && 'written by your status line' },
  { data: 'Videos', needed: false, file: 'any `.mp4`', fills: '`scripts/play-on-show`', without: 'the page Videos is empty',
    look: () => shelf().length > 0 && `${shelf().length} on the shelf` },
  { data: 'The films of Just Rachel', needed: false, file: '`~/.local/share/talk-it-done/scenes/*.mp4` ([docs/films.md](docs/films.md))', fills: 'one download, or your own', without: 'on a Show her home is the yard in place of the pasture with the cows, in a browser it has the three small films of the demo. She plays no scenes',
    look: () => { const n = films().length, m = cowFilms().length; return n + m > 0 && `${n} scenes, ${m} of her home`; } },
  { data: 'How many programs play sound or video now', needed: false, file: 'the media sessions of Windows, a number only', fills: 'Windows itself, when this PC runs WSL', without: 'a tap while the Show listens ends the listening, and pauses nothing',
    look: () => PAUSES && 'a tap on the Show can pause them' },
  { data: 'tmux around your sessions', needed: false, file: 'start `claude` inside `tmux`', fills: 'you', without: '"Stop" works at the PC only, and a closed session cannot be reopened by voice',
    look: () => !!which('tmux') && 'installed' },
];
export const reads = () => READS.map(({ look, ...r }) => { let v = false; try { v = look(); } catch {} return { ...r, there: !!v, says: v || '', without: r.without.replace(/`/g, '') }; });
// In docs/, so its links to there are shorter
export const table = () => ['| Data | Needed | File and format | What fills it | Without it |', '|---|---|---|---|---|', ...READS.map(r => `| ${r.data} | ${r.typing ? '**to talk or type to one**' : r.echo ? '**for an Echo, a phone or a headset**' : r.needed ? '**yes**' : 'no'} | ${r.file} | ${r.fills} | ${r.without[0].toUpperCase()}${r.without.slice(1)} |`)].join('\n').replaceAll('](docs/', '](');
