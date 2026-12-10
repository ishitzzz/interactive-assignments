// Deterministic topic-drift check for a lesson. No model call, no network.
//
// Everything a teacher reads comes out in the lesson's own language, the same
// way the lesson chrome does, so a Hindi lesson never gets an English sentence
// with Hindi nouns dropped into it.
//
// A lesson can end up with a title and visuals about one subject and text and
// questions about another, for example after a teacher edits blocks one at a
// time. We compare the content words on each side and report a mismatch in
// plain words. We never rewrite anything.

import { t, lessonLang } from './lang.js';

const STOP = new Set([
  // English
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'your', 'you', 'are', 'was', 'were', 'has', 'have',
  'had', 'not', 'but', 'they', 'them', 'then', 'than', 'there', 'their', 'these', 'those', 'what', 'when', 'which',
  'while', 'will', 'would', 'can', 'could', 'should', 'may', 'might', 'must', 'about', 'above', 'after', 'again',
  'against', 'all', 'also', 'any', 'because', 'been', 'before', 'being', 'below', 'between', 'both', 'each', 'few',
  'more', 'most', 'much', 'other', 'some', 'such', 'only', 'own', 'same', 'very', 'just', 'here', 'how', 'its',
  'let', 'one', 'two', 'three', 'out', 'over', 'under', 'use', 'used', 'using', 'does', 'did', 'doing', 'done',
  'say', 'says', 'said', 'see', 'seen', 'show', 'shows', 'shown', 'make', 'makes', 'made', 'take', 'takes', 'taken',
  'give', 'gives', 'given', 'get', 'gets', 'got', 'like', 'likes', 'way', 'ways', 'thing', 'things', 'part', 'parts',
  'step', 'steps', 'example', 'examples', 'answer', 'answers', 'question', 'questions', 'lesson', 'lessons', 'student',
  'students', 'teacher', 'class', 'each', 'every', 'first', 'next', 'last', 'new', 'now', 'still', 'even', 'well',
  'able', 'end', 'be', 'by', 'of', 'on', 'at', 'as', 'it', 'is', 'or', 'if', 'so', 'do', 'up', 'we', 'us', 'no',
  'yes', 'than', 'then', 'them', 'they', 'their', 'there', 'where', 'which', 'while', 'who', 'whose', 'why', 'with',
  'within', 'without', 'across', 'before', 'between', 'during', 'through', 'under', 'over', 'into', 'onto', 'upon',
  'from', 'out', 'off', 'per', 'via', 'towards', 'toward', 'becomes', 'become', 'want', 'wants',
  // Devanagari function words
  'और', 'में', 'के', 'की', 'का', 'को', 'से', 'पर', 'यह', 'वह', 'ये', 'वे', 'एक', 'दो', 'तीन', 'है', 'हैं', 'था', 'थी',
  'थे', 'हो', 'होता', 'होती', 'होते', 'नहीं', 'भी', 'तो', 'कि', 'जो', 'ने', 'लिए', 'साथ', 'अब', 'यहाँ', 'वहाँ', 'कर',
  'करना', 'करते', 'करता', 'करती', 'किया', 'करें', 'आप', 'हम', 'इस', 'उस', 'इन', 'उन', 'कोई', 'कुछ', 'सब', 'जैसे',
  'तरह', 'बारे', 'अंत', 'तक', 'बाद', 'पहले', 'फिर', 'कैसे', 'क्या', 'क्यों', 'कहाँ', 'शुरू', 'पाठ', 'प्रश्न', 'उत्तर',
  'जाँचें', 'सकते', 'सकता', 'सकती', 'दिया', 'गया', 'गई', 'गए', 'हुआ', 'हुई', 'हुए', 'रहा', 'रही', 'रहे', 'साथ',
]);

// \p{M} keeps Devanagari matras and the virama attached to their word, so
// "स्टैक" stays one token instead of falling apart into single letters.

// Quantity, degree and direction words turn up in every subject ("बड़ा",
// "value", "change"), so they never count as evidence that two sides of a
// lesson are about the same thing.
const GENERIC = new Set([
  'मान', 'मानों', 'बड़ा', 'बड़ी', 'बड़े', 'छोटा', 'छोटी', 'छोटे', 'बराबर', 'समान', 'संख्या', 'संख्याएँ', 'अंक',
  'अलग', 'ज़्यादा', 'ज्यादा', 'कम', 'तरीका', 'तरीके', 'उदाहरण', 'अभ्यास', 'सवाल', 'चरण', 'आकार', 'दिशा', 'स्थिति',
  'प्रक्रिया', 'बदलाव', 'असर', 'ध्यान', 'बहुत', 'थोड़ा', 'पूरा', 'आधा', 'गुना', 'दोगुना', 'सही', 'गलत', 'पहला',
  'दूसरा', 'तीसरा', 'आखिरी', 'अंदर', 'बाहर', 'भेजें', 'दाईं', 'बाईं', 'ऊपर', 'नीचे',
  'value', 'values', 'number', 'numbers', 'big', 'bigger', 'largest', 'larger', 'small', 'smaller', 'greater',
  'less', 'equal', 'different', 'difference', 'size', 'amount', 'total', 'result', 'correct', 'wrong', 'right',
  'left', 'first', 'second', 'third', 'next', 'previous', 'again', 'time', 'times', 'half', 'double', 'twice',
  'change', 'changes', 'more', 'most', 'least', 'watch', 'look', 'check', 'move', 'moves', 'moving', 'add', 'adds',
  'added', 'keep', 'take', 'give', 'put', 'gets', 'goes', 'went', 'come', 'comes', 'know', 'need', 'want', 'help',
  'work', 'works', 'working', 'point', 'points', 'line', 'lines', 'called', 'call', 'means', 'mean', 'note',
]);

const tokenise = (s) => (String(s || '').toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) || []);

// content words: stopwords dropped, single Latin letters and bare numbers dropped
export function contentWords(s) {
  const out = [];
  for (const w of tokenise(s)) {
    if (STOP.has(w)) continue;
    if (/^\d+$/.test(w)) continue;
    if (w.length < 3) continue;
    out.push(w);
  }
  return out;
}

const same = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b.slice(0, 5)) && b.startsWith(a.slice(0, 5))));

function shares(a, b) {
  for (const x of a) for (const y of b) if (same(x, y)) return true;
  return false;
}

const flat = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(flat).join(' ');
  if (typeof v === 'object') return Object.entries(v).map(([k, x]) => (/^(id|concept|kind|type|mode|game|structure|algorithm|draws|expr)$/.test(k) ? '' : flat(x))).join(' ');
  return '';
};

// The two sides of a lesson: what it says it is, and what it actually teaches.
export function lessonSides(lesson, title) {
  let l = lesson || {};
  if (typeof l === 'string') { try { l = JSON.parse(l); } catch { l = {}; } }
  const concepts = Array.isArray(l.concepts) ? l.concepts.map((c) => (typeof c === 'string' ? c : [c && c.name, c && c.desc].filter(Boolean).join(' '))) : [];
  const head = [l.title || title || ''].join(' ');
  const objectives = [l.summary, l.objectives, ...concepts].filter(Boolean).join(' ');
  const visuals = [];
  const text = [];
  const questions = [];
  // bank questions are served to students too, so they count as teaching text
  const all = [...(Array.isArray(l.blocks) ? l.blocks : []), ...(Array.isArray(l.bank) ? l.bank : [])];
  for (const b of all) {
    if (!b || typeof b !== 'object') continue;
    if (b.type === 'viz' || b.type === 'sim' || b.type === 'graph' || b.type === 'table') {
      visuals.push([b.title, b.caption, b.heading, flat(b.data), flat(b.head)].filter(Boolean).join(' '));
    } else if (b.type === 'question') {
      questions.push([b.stem, flat(b.options), b.explain, b.hint].filter(Boolean).join(' '));
    } else {
      text.push([b.heading, b.title, b.body, flat(b.rows)].filter(Boolean).join(' '));
    }
  }
  return {
    head: contentWords(head),
    objectives: contentWords(objectives),
    visuals: contentWords(visuals.join(' ')),
    text: contentWords(text.join(' ')),
    questions: contentWords(questions.join(' ')),
    firstText: contentWords(text[0] || ''),
    firstQuestion: contentWords(questions[0] || ''),
    hasVisuals: visuals.length > 0,
    hasText: text.length > 0 || questions.length > 0,
  };
}

const topWords = (words, exclude, n) => {
  const count = new Map();
  for (const w of words) {
    if (shares([w], exclude)) continue;
    count.set(w, (count.get(w) || 0) + 1);
  }
  const ranked = [...count.entries()].sort((a, b) => b[1] - a[1]);
  return ranked.slice(0, n).map(([w]) => w);
};

// { drift, a, b, message }. drift is false whenever there is not enough on
// either side to judge, so a thin lesson is never accused.
export function topicDrift(lesson, title) {
  const s = lessonSides(lesson, title);
  // Title and visuals on one side, everything that teaches (objectives, text,
  // questions) on the other. Objectives sit with the teaching side on purpose:
  // when a lesson drifts they drift with the text, and letting them sit with
  // the title would cancel the mismatch out.
  const a = [...new Set([...s.head, ...s.visuals])];
  const b = [...new Set([...s.objectives, ...s.text, ...s.questions])];
  const none = { drift: false, a: [], b: [], message: '' };
  // Only distinctive words are evidence: generic quantity words appear in
  // every subject, so they cannot show that two sides share a topic.
  const ev = (w) => w.filter((x) => !GENERIC.has(x));
  const aE = ev(a), bE = ev(b);
  if (aE.length < 2 || bE.length < 2) return none;
  if (shares(aE, bE)) return none;
  // Name each side the way a person would: the title and objectives first for
  // one side, the first teaching block and first question for the other.
  const uniq = (w) => [...new Set(w)];
  // Name each side in the lesson's own script when it has one, so a Hindi
  // lesson is not named with stray English words from its objectives.
  const dev = /[\u0900-\u097F]/.test(String((lesson || {}).title || title || ''));
  const inScript = (w) => /[\u0900-\u097F]/.test(w) === dev;
  const pick = (list) => {
    const c = uniq(list.filter((w) => !GENERIC.has(w)));
    const same = c.filter(inScript);
    return (same.length >= 2 ? same : c).slice(0, 2);
  };
  const aTop = pick(s.head.filter((w) => !shares([w], b)));
  const bTop = pick([...s.firstText, ...s.firstQuestion, ...s.objectives].filter((w) => !shares([w], a)));
  const lang = lessonLang(lesson || {});
  const aName = aTop.length ? aTop : topWords(s.visuals, b, 2);
  const bName = bTop.length ? bTop : topWords([...s.text, ...s.questions], a, 2);
  return {
    drift: true,
    a: aName,
    b: bName,
    message: t(lang, s.head.length ? 'topic_drift' : 'topic_drift_pictures', { a: aName.join(' '), b: bName.join(' ') }),
  };
}

// One block against its lesson: the words that give it away as off topic.
function offTopicWords(block, lesson, title) {
  if (!block || typeof block !== 'object') return [];
  const s = lessonSides(lesson, title);
  const lessonWords = [...new Set([...s.head, ...s.objectives, ...s.visuals, ...s.text, ...s.questions])].filter((w) => !GENERIC.has(w));
  if (lessonWords.length < 3) return [];
  const mine = contentWords(flat({ title: block.title, caption: block.caption, heading: block.heading, body: block.body, stem: block.stem, options: block.options, explain: block.explain, data: block.data }));
  if (mine.length < 3) return [];
  if (shares(mine, lessonWords)) return [];
  return topWords(mine, lessonWords, 2);
}

// For the model: an English instruction it can act on, used as the retry note.
export function blockOffTopic(block, lesson, title) {
  const words = offTopicWords(block, lesson, title);
  if (!words.length) return '';
  const s = lessonSides(lesson, title);
  const d = topicDrift(lesson, title);
  const about = d.drift ? d.message : `This lesson is about ${s.head.slice(0, 4).join(', ')}.`;
  return `This revision is about ${words.join(' ')}, which is not this lesson. ${about}`;
}

// For the teacher: the same finding, in the lesson's language.
export function blockOffTopicTeacher(block, lesson, title) {
  const words = offTopicWords(block, lesson, title);
  if (!words.length) return '';
  return t(lessonLang(lesson || {}), 'block_off_topic', { a: words.join(' ') });
}

// The dashboard chip label, in the lesson's language.
export function topicChip(lesson) {
  return t(lessonLang(lesson || {}), 'topic_chip');
}
