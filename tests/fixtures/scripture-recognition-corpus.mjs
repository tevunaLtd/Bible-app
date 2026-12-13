import { BIBLE_BOOKS, spokenBookName } from '../../src/engine/voice/scripture/bibleBookDictionary.js';

// The corpus is generated from the canonical 66-book vocabulary so every book
// remains covered when the dictionary changes. It is still version-controlled
// test data: each case has a stable input, expected type and expected result.
export const POSITIVE_CASES = BIBLE_BOOKS.flatMap((book) => {
  const spoken = spokenBookName(book);
  return [
    { input: `${book} 1:1`, book, chapter: 1, verseStart: 1, verseEnd: 1, kind: 'numeric' },
    { input: `${spoken} chapter one verse one`, book, chapter: 1, verseStart: 1, verseEnd: 1, kind: 'spoken' },
    { input: `Open your Bibles to ${spoken} chapter one, verse one.`, book, chapter: 1, verseStart: 1, verseEnd: 1, kind: 'introduced' },
    { input: `${book} chapter one`, book, chapter: 1, verseStart: 1, verseEnd: null, kind: 'chapter' },
    { input: `Please read ${book} chapter one and verse one`, book, chapter: 1, verseStart: 1, verseEnd: 1, kind: 'natural' },
  ];
});

export const NEGATIVE_CASES = [
  'John 50:100', 'Romans chapter 99', 'First Corinthians chapter 99 verse one',
  'This is an ordinary sentence with no passage', 'Open the service planner',
  'The book is on the table', 'next verse', 'switch to KJV',
];

export const SPECIAL_CASES = [
  { input: 'John chapter three verse sixteen', book: 'John', chapter: 3, verseStart: 16, verseEnd: 16 },
  { input: 'John chapter one, verse one.', book: 'John', chapter: 1, verseStart: 1, verseEnd: 1 },
  { input: 'John Chapter TV, verse 16.', book: 'John', chapter: 3, verseStart: 16, verseEnd: 16 },
  { input: 'Psalm one hundred and nineteen verse one hundred and five', book: 'Psalms', chapter: 119, verseStart: 105, verseEnd: 105 },
  { input: 'Romans eight fourteen to seventeen', book: 'Romans', chapter: 8, verseStart: 14, verseEnd: 17 },
  { input: 'Romans eight from verse fourteen to seventeen', book: 'Romans', chapter: 8, verseStart: 14, verseEnd: 17 },
  { input: 'John chapter three from verse sixteen to the end', book: 'John', chapter: 3, verseStart: 16, verseEnd: null },
  { input: 'First Corinthians thirteen verse four', book: '1 Corinthians', chapter: 13, verseStart: 4, verseEnd: 4 },
];
