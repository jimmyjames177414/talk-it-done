// Rachel's scenes. Each is a short film, made outside this repo: <name>.mp4 in FILMS, 960 x 454, with its sound inside if it has one. screen.mjs copies them to
// the Show and show/acts.js plays them there, over the whole page. A scene without a film does not play.
// rank: a scene ends one of the same rank or lower, and gives way to a higher one. Without a rank it is a quiet one, for when nothing happens.
// mood: a quiet one of the town, for that time of the day, without a sound. They come by on Just Rachel's page only (createPassing in moments.mjs)
// late: something is said at the same moment, and the scene comes after it
import { closeSync, openSync, readFileSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { COATS, chosen } from './assistants.mjs';
import { FILMS } from './videos.mjs';

export const SCENES = {
  king: { title: 'KING!', when: 'A task you gave is done', rank: 3 },
  or: { title: 'Report to the O.R.', when: 'Something overreacts: a session fails, or you poke her five times', rank: 3 },
  morning: { title: 'Good morning', when: 'The voice comes on at 7', rank: 2 },
  night: { title: 'Good night', when: 'The voice goes off at 23', rank: 2 },
  knock: { title: 'Knock knock', when: 'A session waits for you at the PC', rank: 3 },
  ask: { title: 'A question for you', when: 'Claude asks for a yes', rank: 1, late: true },
  go: { title: 'On it!', when: 'You said yes', rank: 1, late: true },
  phew: { title: 'Phew', when: 'You said no', rank: 1, late: true },
  stop: { title: 'Stopped', when: 'A task was stopped', rank: 1, late: true },
  popcorn: { title: 'Movie time', when: 'A new video is ready', rank: 2 },
  patience: { title: 'Still going', when: 'A task takes longer than five minutes', rank: 1, late: true },
  meeting: { title: '5 minutes!', when: 'A meeting starts in five minutes', rank: 2 },
  tickle: { title: 'Tickle', when: 'You tap her', rank: 1 },
  clear: { title: 'All clear', when: 'Nobody waits any more', rank: 2 },
  post: { title: 'A new day', when: 'A new sprint day: she hops to the next post of the fence', rank: 1 },
  finish: { title: 'Sprint done', when: 'The last sprint day is over', rank: 2 },
  hot: { title: 'Getting warm', when: 'Claude use passes 80 percent', rank: 1 },
  hello: { title: 'Hello', when: 'A new session opens', rank: 1 },
  huh: { title: 'Huh?', when: 'The Show did not catch what you said', rank: 1, late: true },
  friday: { title: 'Weekend!', when: 'Friday at 17:00', rank: 2 },
  read: { title: 'A good book', when: 'Nothing happens: she reads' },
  jeep: { title: 'Off we go', when: 'Nothing happens: a drive with the beagle' },
  beagle: { title: 'Good dog', when: 'Nothing happens: the beagle comes by' },
  market: { title: 'Apples from the market', mood: 'day' },
  parcels: { title: 'A tower of parcels', mood: 'day' },
  letter: { title: 'A letter for you', mood: 'day' },
  bread: { title: 'Warm bread', mood: 'day' },
  laundry: { title: 'The sock that got away', mood: 'day' },
  stage: { title: 'The stage goes by', mood: 'day' },
  dog: { title: 'The great sausage robbery', mood: 'day' },
  coffee: { title: 'Coffee for two', mood: 'day' },
  carrot: { title: 'The carrot', mood: 'day' },
  page: { title: 'One more page', mood: 'evening' },
  fence: { title: 'Three on the fence', mood: 'evening' },
  lamps: { title: 'The lamps come on', mood: 'evening' },
  sunset: { title: 'The sun goes down', mood: 'evening' },
  stars: { title: 'All of us and the stars', mood: 'night' },
  wish: { title: 'A wish', mood: 'night' },
  // with the highland cow, over the whole page. cow: there may be a film of it for each of the other colours too, in COW
  flick: { title: 'Showing her how it is done', mood: 'day', cow: true },
  flower: { title: 'The flower', mood: 'day', cow: true },
  street: { title: 'Down the street on a cow', mood: 'day', cow: true },
  apple: { title: 'The cow stops', mood: 'day', cow: true },
  book: { title: 'Home at sunset with a book', mood: 'evening', cow: true },
  call: { title: 'Oakly and Moolissa', mood: 'day', cow: true },
};
// By this PC's clock, because the Show's own runs on UTC
export function timeOfDay(d = new Date()) { const m = d.getHours() * 60 + d.getMinutes(); return m >= 7 * 60 && m < 16.5 * 60 ? 'day' : m >= 16.5 * 60 && m < 19.5 * 60 ? 'evening' : 'night'; }
// With Line Rachel on the Show: what the line draws for a scene, and how long that stays. The other scenes do not play there, and no film does
export const LINE = Object.fromEntries(Object.entries({ king: ['done', 4], or: ['wrong', 5.5], morning: ['morning', 9], night: ['night', 9], meeting: ['meeting', 6], popcorn: ['video', 4], read: ['book', 8.5], beagle: ['passing', 5.5], jeep: ['passing', 4] })
  .map(([name, [state, seconds]]) => [name, { state, seconds, rank: SCENES[name].rank || 0, quiet: !SCENES[name].rank, ...(state === 'passing' ? { what: name } : {}) }]));
// Just Rachel's home with the highland cows: a loop for each light and colour (dayginger), small plays that begin and end on its first picture (scratchdayginger), and the films with cow above in the
// other colours (flickblack; the ginger ones lie with her scenes). They lie in FILMS/cow and go to cow/ on the Show. Her page plays them with show/loops.js and show/herd.js; without a loop it is the yard
export const LIGHTS = ['day', 'evening', 'night'], PLAYS = ['scratch', 'fringe', 'shoulder', 'bird'];
export const COW = { folder: 'cow', loops: COATS.flatMap(c => LIGHTS.map(l => l + c)), plays: COATS.flatMap(c => LIGHTS.flatMap(l => PLAYS.map(p => p + l + c))), over: COATS.slice(1).flatMap(c => Object.keys(SCENES).filter(n => SCENES[n].cow).map(n => n + c)) };
export const cowFilms = (dir = FILMS) => found(join(dir, COW.folder), [...COW.loops, ...COW.plays, ...COW.over]);
// These answer the user and always play, the others at most once a minute
export const ANSWERS = ['king', 'or', 'go', 'phew', 'stop', 'huh', 'popcorn'];

// How long a film is, as the file itself says (moov, mvhd). 0 when its parts do not add up to its size: somebody is still writing it
function length(path, size) {
  let fd, seconds = 0, at = 0;
  try {
    fd = openSync(path, 'r');
    while (at < size) {
      const b = Buffer.alloc(48); readSync(fd, b, 0, 48, at);
      const kind = b.toString('latin1', 4, 8), n = b.readUInt32BE(0) === 1 ? Number(b.readBigUInt64BE(8)) : b.readUInt32BE(0);
      if (n < 8) return 0;
      if (kind === 'moov' && b.toString('latin1', 12, 16) === 'mvhd') seconds = b[16] ? Number(b.readBigUInt64BE(40)) / b.readUInt32BE(36) : b.readUInt32BE(32) / b.readUInt32BE(28);
      at += n;
    }
  } catch { return 0; } finally { if (fd !== undefined) closeSync(fd); }
  return at === size && Number.isFinite(seconds) ? seconds : 0;
}
const found = (dir, names) => names.flatMap(name => {
  const path = join(dir, `${name}.mp4`), s = statSync(path, { throwIfNoEntry: false });
  return s?.size ? [{ name, path, size: s.size, at: s.mtimeMs, seconds: length(path, s.size) }] : [];
});
export const films = (dir = FILMS) => found(dir, Object.keys(SCENES));
// How long to wait for a scene to be over. The first picture comes after about a second (measured on a Show). 0: there is none
export const lasts = seconds => seconds ? Math.round(seconds * 1000) + 1000 : 0;
// The same for main.mjs, which has no word from the Show: from who is chosen, the films here and the switch in screen.json
export function sceneMs(name, config, dir = FILMS, who = chosen()) {
  try { if (JSON.parse(readFileSync(config, 'utf8')).scenes === false) return 0; } catch { return 0; }        // no screen at all
  return lasts(who === 'line' ? LINE[name]?.seconds : films(dir).find(f => f.name === name)?.seconds);
}
