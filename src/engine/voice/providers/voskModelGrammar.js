import { BIBLE_BOOKS, BOOK_ALIASES, spokenBookName } from '../scripture/bibleBookDictionary.js';

const SPOKEN_NUMBERS = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
  'eighteen', 'nineteen', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy',
  'eighty', 'ninety', 'hundred', 'thousand',
];

const COMMANDS = ['next verse', 'previous verse', 'next chapter', 'previous chapter', 'repeat', 'clear', 'blackout', 'restore'];

export const VOSK_SCRIPTURE_GRAMMAR = Object.freeze([
  ...BIBLE_BOOKS,
  ...Object.keys(BOOK_ALIASES),
  ...BIBLE_BOOKS.map(spokenBookName),
  'chapter', 'verse', 'verses', 'through', 'to', 'and', 'first', 'second', 'third',
  ...SPOKEN_NUMBERS,
  ...COMMANDS,
]);

export function buildVoskGrammar(profile = 'natural') {
  if (profile !== 'scripture') return undefined;
  return JSON.stringify([...new Set(VOSK_SCRIPTURE_GRAMMAR)]);
}
