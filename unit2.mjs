import { summarize } from './lib/results.js';
const lesson={title:'T',concepts:[{id:'c1',name:'One'},{id:'c2',name:'Two'}],blocks:[
 {id:'q1',type:'question',concept:'c1',stem:'Q1',options:[{text:'a',correct:true},{text:'b',correct:false,misconception:'m'}]},
 {id:'q2',type:'question',concept:'c2',stem:'Q2',options:[{text:'a',correct:true},{text:'b',correct:false,misconception:'m'}]}
],bank:[]};
const ev=(student,type,block,data,ts)=>({student,type,block,data:JSON.stringify(data),ts});
const events=[ev('Solo','start',null,{room:'r'},1),ev('Solo','answer','q1',{option:0,correct:true,ms:1000,room:'r'},2),ev('Solo','skip','q2',{room:'r'},3),ev('Solo','complete',null,{room:'r'},4)];
const r=summarize(lesson,events);
console.log('concepts',JSON.stringify(r.students[0].concepts));
console.log('cstats',JSON.stringify(r.concept_stats.map(c=>[c.name,c.avg,c.answered,c.total,c.rooms])));
console.log('needs_help',JSON.stringify(r.needs_help),'strong',JSON.stringify(r.strong));
