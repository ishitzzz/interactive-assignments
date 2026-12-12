// The reference sim for a topic whose core idea is "two things meet": supply and demand drawn
// together, their intersection marked and labelled, and a control that moves it. It exists because a
// demand curve with two sliders passed every check and still did not teach equilibrium, so the check
// passing is not the standard; this file is the shape the generator has to produce.
process.env.IA_SIMCHECK_MS = '30000';
import fs from 'node:fs';
import { checkSim } from '../lib/simcheck.js';
let pass = 0, fail = 0;
const t = (n, c, x = '') => { if (c) pass++; else fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${c ? '' : ' ' + x}`); };
const html = fs.readFileSync(new URL('./fixtures/sim-supply-demand.html', import.meta.url), 'utf8');
t('both curves are drawn, not one', /D \(demand\)/.test(html) && /S \(supply\)/.test(html));
t('the meeting is drawn as a point', /arc\(px\(qs\), py\(ps\)/.test(html));
t('the meeting is labelled', /equilibrium/.test(html));
t('the equilibrium price and quantity are read out', /Equilibrium price/.test(html) && /quantity /.test(html));
t('the meeting is computed, not hard-coded', /var qs = Math\.max\(0, \(a - b\) \/ 2\), ps = \(a \+ b\) \/ 2;/.test(html));
t('a control moves the meeting', /dEl\.addEventListener\('input', draw\)/.test(html) && /sEl\.addEventListener\('input', draw\)/.test(html));
t('it declares its axes', /window\.axes\(\{ xlabel/.test(html));
const problems = await checkSim(html);
t('the reference sim passes the check', problems.length === 0, JSON.stringify(problems));
console.log(`\n${pass}/${pass + fail} passed`);
if (fail) process.exit(1);
