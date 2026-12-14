// A sim whose spec is refused must leave the student a line where the sim would have been, not a gap.
// The refused path used to delete the block and set a note, so the page looked as if the lesson had
// never had an interactive part. The block now stays, with its id, carrying the unavailable notice.
import { unavailableNoticeHtml } from '../lib/shared.js';
let pass = 0, fail = 0;
const ok = (n, c, x = '') => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : ' ' + x)); };
const en = unavailableNoticeHtml({ lang: 'English' });
const hi = unavailableNoticeHtml({ language: 'Hindi' });
ok('the notice says the interactive part is unavailable', /Interactive part unavailable/.test(en), en.slice(0, 120));
ok('it tells the page it is unavailable', /postMessage/.test(en));
ok('Hindi lessons get the Hindi notice', /उपलब्ध नहीं/.test(hi), hi.slice(0, 120));
ok('the English notice is not used for Hindi', !/Interactive part unavailable/.test(hi));
console.log(`\n${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
