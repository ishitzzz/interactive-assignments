// A sim that draws and responds is kept even when the browser check never came back clean. Only a
// sim that cannot run at all is refused, because that is a dead box.
import fs from 'node:fs';
const gen = fs.readFileSync(new URL('../lib/generate.js', import.meta.url), 'utf8');
let pass = 0, fail = 0;
const t = (n, c) => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}`); };
t('the last candidate is kept when the rounds run out', /if \(prev && !simSourceProblems\(prev\)\.length\) \{/.test(gen));
t('it is returned marked unverified, with the reason kept', /verified: false, rounds: SIM_ROUNDS, note: \('failed the check in all '/.test(gen));
t('the static dead-box gate still refuses', /throw new Error\('Simulation failed verification in all ' \+ SIM_ROUNDS/.test(gen));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
