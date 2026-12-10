import assert from 'node:assert/strict';
import { checkWorkedExamples } from '../lib/worked-example-check.js';
const lesson={blocks:[{type:'text',concept:'c1',worked_example:{setup:'XOR the four bits in 1011.',steps:['XOR reduction is one.','Invert it to get the even parity bit.'],result:'Append one.'}}]};
const result=(model,valid,id='c1')=>async()=>({model,text:JSON.stringify({checks:[{id,valid,issue:valid?'':'The even parity bit is the XOR reduction, not its inverse.',independent_result:'Append 1.'}]})});
await assert.rejects(checkWorkedExamples(lesson,'groq:openai/gpt-oss-120b',{ask:result('groq:openai/gpt-oss-20b',true)}),/independent model family/);
await assert.rejects(checkWorkedExamples(lesson,'groq:openai/gpt-oss-120b',{ask:result('groq:llama-3.3-70b-versatile',false)}),/XOR reduction, not its inverse/);
await assert.rejects(checkWorkedExamples(lesson,'groq:openai/gpt-oss-120b',{ask:result('groq:llama-3.3-70b-versatile',true,'c2')}),/did not provide an independent result/);
assert.equal(await checkWorkedExamples(lesson,'groq:openai/gpt-oss-120b',{ask:result('cloudflare:@cf/meta/llama-3.3-70b-instruct',true)}),'llama');
console.log('Worked example review: 4 assertions passed');
