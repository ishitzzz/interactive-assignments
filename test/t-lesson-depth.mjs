import assert from 'node:assert/strict';
import { checkLessonDepth, putWorkedExamplesOnPage } from '../lib/lesson-depth.js';
const block = {type:'text',concept:'c1',body:[
  'An XOR gate outputs one when precisely one of two inputs is high. It compares the two inputs rather than simply asking whether any input is high.',
  'Read a truth table one row at a time. Each row specifies a complete pair of input values, and the output column records what the circuit produces for that pair.',
  'Keep XOR separate from OR. When both inputs are high, ordinary OR stays high but XOR turns off, because there is no difference left between the inputs to detect.'
].join('\n\n'),worked_example:{heading:'Worked example: a mismatch detector',setup:'A circuit compares two stored bits that are expected to match.',steps:['Apply a high value to A and a low value to B.','Those two bits are unequal, so the XOR output becomes high.'],result:'The high output flags a mismatch, rather than saying which bit is wrong.'}};
const sample=()=>({concepts:[{id:'c1',teaching_mode:'visual'}],blocks:[structuredClone(block),{type:'table',concept:'c1'},{type:'question',concept:'c1'}]});
let x=sample(); assert.equal(checkLessonDepth(x),x); assert.match(putWorkedExamplesOnPage(x).blocks[0].body,/\*\*Worked example/);
x=sample();x.blocks[0].body=x.blocks[0].body.replaceAll('\n',' ');assert.throws(()=>checkLessonDepth(x),/three distinct/);
x=sample();delete x.blocks[0].worked_example;assert.throws(()=>checkLessonDepth(x),/worked_example/);
x=sample();x.blocks.splice(1,1);assert.throws(()=>checkLessonDepth(x),/relevant visual/);
x=sample();x.concepts[0].teaching_mode='dynamic';assert.throws(()=>checkLessonDepth(x),/interaction/);
x=sample();x.concepts[0].teaching_mode='dynamic';x.blocks[1].type='sim';assert.equal(checkLessonDepth(x),x);
x=sample();x.blocks.unshift(x.blocks.pop());assert.throws(()=>checkLessonDepth(x),/before asking questions/);
x=sample();x.concepts[0].teaching_mode='abstract';assert.throws(()=>checkLessonDepth(x),/why a visual/);
x.concepts[0].visual_reason='The example is an analysis of wording rather than a spatial relationship.';assert.equal(checkLessonDepth(x),x);
console.log('Lesson depth: 9 assertions passed');
