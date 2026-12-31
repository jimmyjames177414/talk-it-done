// Is my-day.json right, and what will the Show make of it? It only reads.
//   scripts/my-day [file]
import { MY_DAY, faults, numbers, readMyDay } from '../service/src/my-day.mjs';
import { tilde } from './lib.mjs';

const file = process.argv[2] || MY_DAY, { data, at, problem } = readMyDay(file), wrong = problem ? [] : faults(data);
if (problem) { console.log(`${tilde(file)} is ${problem}${problem === 'missing' ? '. examples/my-day.json is one to copy; docs/my-day.md says what each part is' : ''}.`); process.exitCode = 1; }
else {
  for (const w of wrong) console.log(`FAIL  ${w}`);
  const { waiting, ...shown } = numbers({ day: data, at }), names = { sprintDay: 'Sprint day', hoursLeft: 'Hours left', openTasks: 'Tasks', myPrs: 'My PRs', reviews: 'To review', nextMeeting: 'Next meeting', from: 'From' };
  for (const [k, v] of Object.entries(shown)) console.log(`${names[k].padEnd(14)}${v}`);
  if (!Object.keys(shown).length) console.log(Date.now() - at > 86_400_000 ? 'Nothing is shown: these numbers are older than a day.' : 'Nothing is shown.');
  if (wrong.length) process.exitCode = 1;
}
