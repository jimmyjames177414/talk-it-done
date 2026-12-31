// Takes the place of service/media/pause.ps1 in the tests: node pretend_pause.mjs <log> <answer> [<answer> ...]. "hang" says nothing at all, "slow ..." begins late, "file:<path>" says what stands there
import { appendFileSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
const [log, ...answers] = process.argv.slice(2), note = t => appendFileSync(log, `${t}\n`);
note('began'); if (answers[0] === 'slow') { answers.shift(); await new Promise(r => setTimeout(r, 300)); }
process.stdout.write('ready\r\n');
const lines = createInterface({ input: process.stdin });
lines.on('line', l => { note(l); let a = answers.length > 1 ? answers.shift() : answers[0]; if (a.startsWith('file:')) a = readFileSync(a.slice(5), 'utf8'); if (a !== 'hang') process.stdout.write(`${a}\r\n`); });
lines.on('close', () => { note('ended'); if (answers[0] === 'hang') setInterval(() => {}, 1000); });
