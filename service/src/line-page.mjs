// The whole page of "Line Rachel" as one string: show/line-rachel.html with the engine out of show/line.html, the player and the tables put in.
// The engine stays the file it was built as. What the page needs otherwise is cut here, and a cut that does not hit exactly once stops the build:
// a new engine must not half fit.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASSISTANTS } from './assistants.mjs';
import { LINE } from './scenes.mjs';

const SHOW = join(import.meta.dirname, 'show'), read = f => readFileSync(join(SHOW, f), 'utf8'), json = x => JSON.stringify(x).replace(/[\u2028\u2029]/g, ' ').replace(/</g, '\\u003c');
// What the engine draws for the states that are asked for here, and the page itself in a frame without a picture
const USED = ['tick', 'question', 'knot', 'cup', 'sun', 'moon', 'play', 'beagle', 'horse', 'jeep'];
export const CUTS = [
  ['REC=/[?&]rec/.test(location.search)', 'REC=true'],                      // its pictures come when the page asks for them
  ['if(REC)auto=false', ''],                                               // but the clock goes on writing itself
  ['o.push([C.X[i],C.Y[i]])', 'o.push([C.X[i],C.Y[i],C.V[i],C.K[i]])'],    // where the pen was lifted and what colour it had, for the line that bends into another page
  // It begins when the page says so. edge: how high the line leaves on the right, without a list of all points sixty times a second
  ["line('rest',{time:Q.get('time'),working:+(Q.get('working')??3),waits:+(Q.get('waits')??1)});if(Q.get('state'))line(Q.get('state'));", 'line.edge=()=>{for(let i=CN-1;i>0;i--)if(C.X[i]<=W+1)return C.Y[i];return B};'],
];
export function cut(source, cuts = CUTS) {
  let e = source.slice(source.indexOf('<script>') + 8, source.lastIndexOf('</script>')).trim();
  for (const [a, b] of cuts) { if (e.split(a).length !== 2) throw new Error(`the engine has changed: not exactly one "${a.slice(0, 40)}"`); e = e.replace(a, () => b); }
  return e;
}
// Its drawings stand in one line of their own: const DATA={...};
export function slim(engine) {
  engine = engine.replace(/^\s*\/\/.*\n/gm, '');      // its notes are for the user who builds it
  const m = /^const DATA=(\{.*\});$/m.exec(engine); if (!m) throw new Error('the engine has changed: its drawings are not where they were');
  const d = JSON.parse(m[1]), missing = USED.filter(n => !d.drawings[n]); if (missing.length || !d.people.rachel) throw new Error(`the engine has no drawing: ${missing.join(', ') || 'rachel'}`);
  const small = { ...d, people: { rachel: d.people.rachel }, drawings: Object.fromEntries(USED.map(n => [n, d.drawings[n]])) };
  return engine.replace(m[0], () => `const DATA=window.DATA=${json(small)};`);
}
// life: whether her little stories come by themselves
export function linePage(life = true) {
  const inScript = s => s.trim().replace(/<\/script/gi, '<\\/script');
  const parts = { engine: inScript(slim(cut(read('line.html')))), player: inScript(read('player.js')), round: inScript(read('round.js')), agents: inScript(read('agents.js')), hold: `${inScript(read('hold.js'))}\n${inScript(read('pick.js'))}`, scenes: json(LINE), life: String(!!life), assistants: json({ now: 'line', all: ASSISTANTS.map(({ id, name }) => ({ id, name })) }) };
  return read('line-rachel.html').replace(/\{\{(\w+)\}\}/g, (m, k) => parts[k] ?? m);
}
