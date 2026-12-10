const HI = {
  not_quite: 'यह सही नहीं है।',
  not_quite_why: 'यह सही नहीं है। कारण नीचे देखिए:',
  not_quite_again: 'यह सही नहीं है। नीचे दिया कारण पढ़िए, फिर दूसरा विकल्प चुनिए।',
  try_another: 'दूसरा विकल्प चुनिए',
  correct: 'सही।',
  correct_by: '{name} ने सही किया।',
  added_for_you: 'आपके लिए जोड़ा गया',
  look_another_way: 'आइए {name} को दूसरे तरीके से देखें',
  you_missed: 'आपसे यह छूटा:',
  idea_again: 'यही बात एक अलग उदाहरण से समझिए, इसलिए संख्याएँ आपके प्रश्न से नहीं मिलेंगी।',
  bonus_question: 'बोनस प्रश्न',
  practice: 'अभ्यास',
  learn_another_way: 'इसे दूसरे तरीके से सीखें',
  got_it: 'समझ गया',
  still_learning: 'अभी सीख रहे हैं',
  got_it_chip: 'समझ आ गया',
  quick_check: 'आपके लिए छोटी जाँच',
};
const EN = {
  not_quite: 'Not quite.',
  not_quite_why: 'Not quite. Here is why:',
  not_quite_again: 'Not quite. Read why under the question, then try another option.',
  try_another: 'Pick another answer',
  correct: 'Correct.',
  correct_by: '{name} got it.',
  added_for_you: 'Added for you',
  look_another_way: 'Let us look at {name} another way',
  you_missed: 'You missed:',
  idea_again: 'Here is the idea again with a different example, so the numbers will not match your question.',
  bonus_question: 'Bonus question',
  practice: 'practice',
  learn_another_way: 'Learn it another way',
  got_it: 'Got it',
  still_learning: 'Still learning this',
  got_it_chip: 'Got it',
  quick_check: 'Quick check for you',
};
const TABLES = { hindi: HI };
export const langKey = (language) => {
  const k = String(language || '').trim().toLowerCase();
  if (k === 'hindi' || k === 'हिंदी' || k === 'hi') return 'hindi';
  return 'english';
};
export const stringsFor = (language) => ({ ...EN, ...(TABLES[langKey(language)] || {}) });
export const t = (language, key, vars) => {
  const s = stringsFor(language)[key] ?? key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s;
};
