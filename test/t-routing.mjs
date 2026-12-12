// Which lane a concept takes decides whether its sim costs about a second (a tested shape) or six or
// more (HTML written from scratch). Ohm's law went freeform because its explore prompt said "press
// the buttons", which is an instruction to the student, not a description of the concept.
import { specShape } from '../lib/generate.js';
let pass = 0, fail = 0;
const t = (n, c, x = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const L = (title) => ({ title, concepts: [] });
t('the live Ohm block routes to plot', specShape({ concept: 'c1', title: 'The relationship between voltage, current and resistance', explore_prompt: 'Press the buttons in different orders and describe what the state line shows and why.' }, L("Ohm's Law: Voltage, Current and Resistance")) === 'plot');
t('an explore prompt about buttons does not force freeform', specShape({ title: 'Current against voltage', explore_prompt: 'Click the button when you are ready.' }, L('Ohm law')) === 'plot');
t('a state machine still routes to freeform', specShape({ title: 'Transaction states and locks', explore_prompt: 'Press the buttons to step the lock state' }, L('Transactions and concurrency')) === 'freeform');
t('two things meeting routes to meet', specShape({ title: 'Where supply meets demand' }, L('Supply and demand: how markets reach equilibrium')) === 'meet');
t('a structure that grows routes to grow', specShape({ title: 'Inserting a value into a binary search tree' }, L('Binary search trees')) === 'grow');
t('nothing recognisable routes to freeform', specShape({ title: 'Lab safety rules' }, L('Lab safety')) === 'freeform');
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
