// The page of the Show in your browser, with made-up sessions and numbers. No Home Assistant, no Show, no Claude: nothing here is real and nothing is sent.
//   scripts/demo                  serves it at http://127.0.0.1:4545, for this PC only, until Ctrl-C
//   scripts/demo --port 4600
//   scripts/demo --films <folder> plays the films in that folder (docs/films.md). Without it: yours, where they lie for the Show
//   scripts/demo --write <folder> writes the pages and the small films there instead: demo.html opens by itself, also without this program
// Three small films come with it, examples/films/cow, so that Just Rachel's home is there without the download too.
import { copyFileSync, createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ASSISTANTS, coatOf } from '../service/src/assistants.mjs';
import { clock, numbers } from '../service/src/my-day.mjs';
import { COW, LIGHTS, SCENES, cowFilms, films } from '../service/src/scenes.mjs';
import { page } from '../service/src/screen.mjs';
import { FILMS } from '../service/src/videos.mjs';

const { values: opt } = parseArgs({ options: { port: { type: 'string', default: '4545' }, films: { type: 'string' }, write: { type: 'string' } } });
const day = JSON.parse(readFileSync(join(import.meta.dirname, '../examples/my-day.json'), 'utf8')), now = new Date();
// Whole folders only: a home with one light from here and one from there would change its look in the evening
const small = join(import.meta.dirname, '../examples/films'), given = opt.write ? small : opt.films || FILMS, there = cowFilms(given).filter(f => f.seconds && !COW.over.includes(f.name));
const home = LIGHTS.every(l => there.some(f => f.name === `${l}ginger`)) ? there : cowFilms(small), acts = films(given).filter(f => f.seconds);
const files = new Map([...home.map(f => [`${COW.folder}/${f.name}.mp4`, f]), ...acts.map(f => [`scenes/${f.name}.mp4`, f])]);
const shows = { today: coatOf('daily', now), home: home.map(({ name, size }) => ({ name, size })), acts: acts.map(({ name, seconds }) => ({ name, seconds, rank: SCENES[name].rank, late: SCENES[name].late, mood: SCENES[name].mood })) };
const shown = numbers({ day, at: Date.now(), waiting: 0, use: { percent: 41, until: Date.now() + 3_600_000 } }, now);
if (shown.nextMeeting === 'none left') shown.nextMeeting = clock(new Date((Math.ceil(now / 1_800_000) + 1) * 1_800_000));      // in the evening too there is something to see
const pages = { '/': readFileSync(join(import.meta.dirname, 'demo.html'), 'utf8').replace(/\{\{((?:typing|talk|ask|calls)\.\w+)\}\}/g, (_, f) => readFileSync(join(import.meta.dirname, '../service/src/show', f), 'utf8').trim()).replace('{{numbers}}', () => JSON.stringify(shown)).replace('{{films}}', () => JSON.stringify(shows)).replace('{{assistants}}', () => JSON.stringify(ASSISTANTS.map(({ id, name }) => ({ id, name })))),
  ...Object.fromEntries(ASSISTANTS.map(a => [`/${a.id}.html`, page({}, true, a.id, true, true, true)])) };      // as in a browser: it can be typed on
if (opt.write) {
  mkdirSync(opt.write, { recursive: true }); for (const [p, html] of Object.entries(pages)) writeFileSync(join(opt.write, p === '/' ? 'demo.html' : p.slice(1)), html);
  mkdirSync(join(opt.write, COW.folder), { recursive: true }); for (const [name, f] of files) copyFileSync(f.path, join(opt.write, name));
  console.log(`Wrote ${Object.keys(pages).length} pages to ${opt.write}. Open demo.html there.`);
} else {
  const server = createServer((q, a) => {
    const path = q.method === 'GET' && [`127.0.0.1:${opt.port}`, `localhost:${opt.port}`].includes(q.headers.host) ? new URL(q.url, 'http://x').pathname : '', html = Object.hasOwn(pages, path) && pages[path], film = files.get(path.slice(1));
    if (film) {                                      // in pieces, as a browser asks for a film
      const m = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range || ''), from = m ? +m[1] : 0, to = Math.min(m?.[2] ? +m[2] : Infinity, film.size - 1);
      if (from > to) { a.writeHead(416, { 'Content-Range': `bytes */${film.size}` }); return a.end(); }
      a.writeHead(m ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(m ? { 'Content-Range': `bytes ${from}-${to}/${film.size}` } : {}) });
      return createReadStream(film.path, { start: from, end: to }).on('error', () => a.destroy()).pipe(a);
    }
    a.writeHead(html ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); a.end(html || '');
  });
  server.on('error', err => { console.error(err.code === 'EADDRINUSE' ? `Stopped: port ${opt.port} is taken. Another one: scripts/demo --port 4600` : `Stopped: ${err.message}`); process.exit(1); });
  server.listen(Number(opt.port), '127.0.0.1', () => console.log(`Open http://127.0.0.1:${opt.port} in your browser. Ctrl-C ends it.`));
}
