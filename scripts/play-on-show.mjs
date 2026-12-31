// Puts a video on the Show's shelf, and plays it there, sound and all.
//   scripts/play-on-show <file.mp4>...            while voice is on (its hours, 7:00 to 23:00) it starts at once, otherwise it waits to be asked for
//   scripts/play-on-show <file.mp4> --again       plays it once more
//   scripts/play-on-show <file.mp4>... --shelf    only puts them there
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { DO } from '../service/src/screen.mjs';
import { KEEP_DAYS, LIST, SHELF, localDay, shelf, title } from '../service/src/videos.mjs';
import { SCREEN, SPEECH, which, writeAtomic } from './lib.mjs';

const stop = text => { console.error(text); process.exit(1); };
const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: { again: { type: 'boolean' }, shelf: { type: 'boolean' } } });
const files = positionals.map(f => f.replace(/^file:\/\/\//, '').replace(/^([A-Za-z]):[\\/]/, (_, d) => `/mnt/${d.toLowerCase()}/`).replace(/\\/g, '/'));
if (!files.length || files.some(f => !/\.mp4$/i.test(f) || !existsSync(f))) stop('usage: scripts/play-on-show <file.mp4>... [--again | --shelf]');
if (!existsSync(SCREEN) || !existsSync(dirname(DO))) stop('there is no screen: scripts/show sets it up, or scripts/screen in a browser');
const ffmpeg = which('ffmpeg') || join(SPEECH, 'ffmpeg');      // the second one comes with scripts/speech
if (!existsSync(ffmpeg)) stop('ffmpeg is not installed');
const run = (...args) => spawnSync(ffmpeg, ['-hide_banner', '-nostdin', '-nostats', '-y', ...args], { encoding: 'utf8' });
mkdirSync(SHELF, { recursive: true, mode: 0o700 });
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
for (const f of readdirSync(SHELF)) { const pid = /^\.(\d+)\./.exec(f)?.[1]; if (pid && !alive(Number(pid))) rmSync(join(SHELF, f), { force: true }); }       // what a stopped run left half-made

const oldest = new Date(); oldest.setDate(oldest.getDate() - KEEP_DAYS + 1);
let last = null, made = 0, failed = 0;
for (const file of files) {
  const s = statSync(file), at = Math.round(s.mtimeMs), from = `${file} ${s.size} ${at}`, t = title(file, s.mtime);
  if (t.day < localDay(oldest)) { console.log(`${basename(file)} is older than ${KEEP_DAYS} days: left out`); continue; }
  const stem = basename(file).replace(/\.mp4$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60), same = v => v.day === t.day && v.id.replace(/-[^-]*$/, '') === stem;
  const have = shelf().find(v => v.from === from || (same(v) && v.at >= at));          // the same file, or a later one of that name and day
  if (have) { last = have; continue; }
  const id = `${stem}-${Math.round(at / 1000).toString(36)}`, film = join(SHELF, `.${process.pid}.mp4`), picture = join(SHELF, `.${process.pid}.jpg`);
  // the Show's own size: 1080p at 60 is too much for it
  const r = run('-i', file, '-vf', 'scale=960:-2,fps=30', '-c:v', 'libx264', '-profile:v', 'main', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '24', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', film);
  if (r.status !== 0) { rmSync(film, { force: true }); failed++; console.error(`ffmpeg could not make a copy of ${basename(file)} for the Show: ${(r.stderr || r.error?.message || '').trim().split('\n').at(-1)}`); continue; }
  for (const second of ['3', '0']) if (!existsSync(picture)) run('-ss', second, '-i', film, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '5', picture);       // 0: it is shorter than that
  if (existsSync(picture)) renameSync(picture, join(SHELF, `${id}.jpg`));
  renameSync(film, join(SHELF, `${id}.mp4`));
  const [, h, m, sec] = /Duration: (\d+):(\d+):(\d+)/.exec(r.stderr) || [];
  last = { id, ...t, at, seconds: h * 3600 + m * 60 + Number(sec) || 0, from }; made++;
  const old = shelf(), keep = [last, ...old.filter(v => v.id !== id && !same(v) && v.day >= localDay(oldest))].sort((a, b) => b.at - a.at);
  writeAtomic(LIST, JSON.stringify(keep, null, 1));
  for (const v of old) if (!keep.some(k => k.id === v.id)) for (const e of ['mp4', 'jpg']) rmSync(join(SHELF, `${v.id}.${e}`), { force: true });
}
if (opt.shelf) { writeAtomic(DO, JSON.stringify({ at: Date.now(), do: 'shelf' })); console.log(`${made} put on the shelf, ${shelf().length} there now`); }
else if (!last) { if (!failed) stop('nothing to play'); }
else if (!made && !opt.again) console.log('the Show has had this one already: add --again to play it once more');
else { writeAtomic(DO, JSON.stringify({ at: Date.now(), do: opt.again ? 'start' : 'new', id: last.id })); console.log('handed to the Show'); }
if (failed) process.exitCode = 1;
