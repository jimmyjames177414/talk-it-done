// Who is on the Show: each assistant is a whole look of the page, and a voice. The user picks one on the Show itself, under the cog, Assistant.
// Another one is a line here, its page in screen.mjs, and a voice that service/speech has a recording of. docs/make-it-yours.md says how.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const ASSISTANTS = [
  { id: 'rachel', name: 'Just Rachel', voice: 'bright' },
  { id: 'line', name: 'Line Rachel', voice: 'line' },
];
export const CHOICE = join(process.env.TALK_IT_DONE_STATE || join(homedir(), '.local/state/talk-it-done'), 'assistant.json');
export const known = id => ASSISTANTS.some(a => a.id === id);
// The first one when nobody has chosen yet, or the file says something else
export function chosen(file = CHOICE) { try { const { id } = JSON.parse(readFileSync(file, 'utf8')); if (known(id)) return id; } catch {} return ASSISTANTS[0].id; }
export function choose(id, file = CHOICE) {
  if (!known(id)) throw new Error('no such assistant');
  write(file, { id });
}
function write(file, what) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(`${file}.${process.pid}`, `${JSON.stringify(what)}\n`, { mode: 0o600 }); renameSync(`${file}.${process.pid}`, file);
}
// The colour of Just Rachel's cows, a setting of her own: one of COATS, or another one every day. Kept beside the choice of the assistant
export const COATS = ['ginger', 'black', 'cream'], COATED = join(dirname(CHOICE), 'cow.json');
export function picked(file = COATED) { try { const { coat } = JSON.parse(readFileSync(file, 'utf8')); if (coat === 'daily' || COATS.includes(coat)) return coat; } catch {} return COATS[0]; }
export function pickCoat(coat, file = COATED) { if (coat !== 'daily' && !COATS.includes(coat)) return false; write(file, { coat }); return true; }
export const coatOf = (pick, d = new Date()) => pick === 'daily' ? COATS[Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000) % COATS.length] : pick;
