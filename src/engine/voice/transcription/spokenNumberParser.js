const NUMBER_VALUES = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const ORDINAL_VALUES = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20 };
const NUMBER_WORDS = new Set([...Object.keys(NUMBER_VALUES), ...Object.keys(ORDINAL_VALUES), 'hundred', 'thousand', 'and']);
const TENS = new Set(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']);

function numberWordsToDigits(words) {
  let total = 0; let current = 0; let found = false;
  for (const token of words.toLowerCase().replace(/-/g, ' ').split(/\s+/).filter(Boolean)) {
    if (token === 'and') continue;
    if (Object.prototype.hasOwnProperty.call(ORDINAL_VALUES, token)) { current += ORDINAL_VALUES[token]; found = true; }
    else if (Object.prototype.hasOwnProperty.call(NUMBER_VALUES, token)) { current += NUMBER_VALUES[token]; found = true; }
    else if (token === 'hundred') { current = (current || 1) * 100; found = true; }
    else if (token === 'thousand') { total += (current || 1) * 1000; current = 0; found = true; }
  }
  return found ? String(total + current) : null;
}

// Ambiguous repairs are only made in scripture grammar by the reference parser.
// This prevents ordinary speech containing “tree”, “TV”, or “fore” from becoming a reference.
export function normaliseSpokenNumbers(input = '') {
  const repairedSpeech = String(input).toLowerCase()
    .replace(/\bchapter\s+(?:the\s+)?(?:t[.\s-]*v|tee[\s-]*vee|tree|free)\b/g, 'chapter 3')
    .replace(/\bchapter\s+(?:the\s+)?(?:won|wun)\b/g, 'chapter 1')
    .replace(/\bchapter\s+(?:the\s+)?(?:to|too)\b/g, 'chapter 2')
    // Speech recognition often turns "verse thirteen" into "first three"
    // and "verse" into "this" or "dis". These repairs are only enabled
    // after an explicit chapter cue, so normal conversation is untouched.
    .replace(/\bchapter\s+([^,;.!?]+?)\s+first\s+three\b/g, 'chapter $1 verse thirteen')
    .replace(/\bchapter\s+([^,;.!?]+?)\s+(?:this|dis)\s+([a-z0-9-]+)\b/g, 'chapter $1 verse $2')
    .replace(/\bverse\s+(?:for|fore)\b/g, 'verse 4')
    .replace(/\bverse\s+(?:ate)\b/g, 'verse 8')
    .replace(/\bfirst\b/g, '1').replace(/\bsecond\b/g, '2').replace(/\bthird\b/g, '3')
    .replace(/(?<=[A-Za-z])[–—-](?=[A-Za-z])/g, ' ');
  const words = repairedSpeech.split(/\s+/).filter(Boolean); const result = [];
  for (let index = 0; index < words.length;) {
    if (!NUMBER_WORDS.has(words[index])) { result.push(words[index]); index += 1; continue; }
    let end = index; const first = words[index]; const next = words[index + 1];
    if (next === 'hundred' || next === 'thousand') { end += 1; while (end + 1 < words.length && NUMBER_WORDS.has(words[end + 1])) end += 1; }
    else if (TENS.has(first)) { if (next === 'and' && words[index + 2] && NUMBER_VALUES[words[index + 2]] < 10) end += 2; else if (next && NUMBER_VALUES[next] < 10) end += 1; }
    result.push(numberWordsToDigits(words.slice(index, end + 1).join(' ')) || words.slice(index, end + 1).join(' ')); index = end + 1;
  }
  return result.join(' ');
}

export function getSpeechCorrectionDetails(input = '') {
  const text = String(input).toLowerCase(); const corrections = [];
  const add = (pattern, to, reason) => { const match = text.match(pattern); if (match) corrections.push({ from: match[0], to, reason }); };
  add(/\b(?:t[.\s-]*v|tee[\s-]*vee|tree|free)\b/, '3', 'phonetic chapter correction');
  add(/\b(?:won|wun)\b/, '1', 'phonetic chapter correction');
  if (/\bchapter\s+(?:the\s+)?(?:to|too)\b/.test(text)) add(/\b(?:to|too)\b/, '2', 'phonetic chapter correction');
  if (/\bverse\b/.test(text)) add(/\b(?:for|fore)\b/, '4', 'phonetic verse correction');
  if (/\bverse\b/.test(text)) add(/\bate\b/, '8', 'phonetic verse correction');
  add(/\bchapter\s+[^,;.!?]+?\s+first\s+three\b/, 'verse 13', 'contextual spoken-number correction');
  add(/\bchapter\s+[^,;.!?]+?\s+(?:this|dis)\s+[a-z0-9-]+\b/, 'verse', 'contextual verse-word correction');
  return corrections;
}

export { NUMBER_VALUES, ORDINAL_VALUES };
