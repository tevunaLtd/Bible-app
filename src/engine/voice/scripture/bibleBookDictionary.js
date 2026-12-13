// Canonical Bible vocabulary. Aliases are data-only so the parser can be
// reused by the browser, tests, and future speech providers.
export const BIBLE_BOOKS = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
  '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah',
  'Esther', 'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah',
  'Lamentations', 'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum',
  'Habakkuk', 'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts',
  'Romans', '1 Corinthians', '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians',
  '1 Thessalonians', '2 Thessalonians', '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James',
  '1 Peter', '2 Peter', '1 John', '2 John', '3 John', 'Jude', 'Revelation',
];

export const BOOK_ALIASES = Object.freeze({
  genesis: 'Genesis', gen: 'Genesis', exodus: 'Exodus', exod: 'Exodus', exo: 'Exodus',
  leviticus: 'Leviticus', lev: 'Leviticus', numbers: 'Numbers', num: 'Numbers',
  deuteronomy: 'Deuteronomy', deut: 'Deuteronomy', joshua: 'Joshua', josh: 'Joshua',
  judges: 'Judges', judg: 'Judges', ruth: 'Ruth',
  '1 samuel': '1 Samuel', 'first samuel': '1 Samuel', '1 sam': '1 Samuel', 'first sam': '1 Samuel',
  '2 samuel': '2 Samuel', 'second samuel': '2 Samuel', '2 sam': '2 Samuel', 'second sam': '2 Samuel',
  '1 kings': '1 Kings', 'first kings': '1 Kings', '1 king': '1 Kings', 'first king': '1 Kings',
  '2 kings': '2 Kings', 'second kings': '2 Kings', '2 king': '2 Kings', 'second king': '2 Kings',
  '1 chronicles': '1 Chronicles', 'first chronicles': '1 Chronicles', '1 chron': '1 Chronicles', 'first chron': '1 Chronicles',
  '2 chronicles': '2 Chronicles', 'second chronicles': '2 Chronicles', '2 chron': '2 Chronicles', 'second chron': '2 Chronicles',
  ezra: 'Ezra', nehemiah: 'Nehemiah', neh: 'Nehemiah', esther: 'Esther', est: 'Esther', job: 'Job',
  psalms: 'Psalms', psalm: 'Psalms', ps: 'Psalms', proverbs: 'Proverbs', prov: 'Proverbs', pro: 'Proverbs',
  ecclesiastes: 'Ecclesiastes', eccl: 'Ecclesiastes', eccles: 'Ecclesiastes',
  'song of solomon': 'Song of Solomon', 'song of songs': 'Song of Solomon', 'song of sol': 'Song of Solomon',
  isaiah: 'Isaiah', isa: 'Isaiah', jeremiah: 'Jeremiah', jer: 'Jeremiah', lamentations: 'Lamentations', lam: 'Lamentations',
  ezekiel: 'Ezekiel', ezek: 'Ezekiel', daniel: 'Daniel', dan: 'Daniel', hosea: 'Hosea', hos: 'Hosea', joel: 'Joel',
  amos: 'Amos', obadiah: 'Obadiah', obad: 'Obadiah', jonah: 'Jonah', jon: 'Jonah', micah: 'Micah', mic: 'Micah',
  nahum: 'Nahum', nah: 'Nahum', habakkuk: 'Habakkuk', hab: 'Habakkuk', zephaniah: 'Zephaniah', zeph: 'Zephaniah',
  haggai: 'Haggai', hag: 'Haggai', zechariah: 'Zechariah', zech: 'Zechariah', malachi: 'Malachi', mal: 'Malachi',
  matthew: 'Matthew', matt: 'Matthew', mt: 'Matthew', mark: 'Mark', mk: 'Mark', luke: 'Luke', lk: 'Luke', john: 'John', jn: 'John',
  acts: 'Acts', romans: 'Romans', rom: 'Romans',
  '1 corinthians': '1 Corinthians', 'first corinthians': '1 Corinthians', '1 cor': '1 Corinthians', 'first cor': '1 Corinthians',
  '2 corinthians': '2 Corinthians', 'second corinthians': '2 Corinthians', '2 cor': '2 Corinthians', 'second cor': '2 Corinthians',
  galatians: 'Galatians', gal: 'Galatians', ephesians: 'Ephesians', eph: 'Ephesians', philippians: 'Philippians', phil: 'Philippians',
  colossians: 'Colossians', col: 'Colossians', philemon: 'Philemon', philem: 'Philemon', phm: 'Philemon',
  '1 thessalonians': '1 Thessalonians', 'first thessalonians': '1 Thessalonians', '1 thess': '1 Thessalonians', 'first thess': '1 Thessalonians',
  '2 thessalonians': '2 Thessalonians', 'second thessalonians': '2 Thessalonians', '2 thess': '2 Thessalonians', 'second thess': '2 Thessalonians',
  '1 timothy': '1 Timothy', 'first timothy': '1 Timothy', '1 tim': '1 Timothy', 'first tim': '1 Timothy',
  '2 timothy': '2 Timothy', 'second timothy': '2 Timothy', '2 tim': '2 Timothy', 'second tim': '2 Timothy',
  titus: 'Titus', tit: 'Titus', hebrews: 'Hebrews', heb: 'Hebrews', james: 'James', jas: 'James',
  '1 peter': '1 Peter', 'first peter': '1 Peter', '1 pet': '1 Peter', 'first pet': '1 Peter',
  '2 peter': '2 Peter', 'second peter': '2 Peter', '2 pet': '2 Peter', 'second pet': '2 Peter',
  '1 john': '1 John', 'first john': '1 John', '2 john': '2 John', 'second john': '2 John', '3 john': '3 John', 'third john': '3 John',
  jude: 'Jude', jud: 'Jude', revelation: 'Revelation', rev: 'Revelation', apocalypse: 'Revelation',
});

export const BOOK_PATTERN = Object.keys(BOOK_ALIASES)
  .sort((left, right) => right.length - left.length)
  .map((alias) => alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|');

export function resolveBibleBook(value = '') {
  return BOOK_ALIASES[String(value).replace(/\s+/g, ' ').trim().toLowerCase()] || null;
}

export function spokenBookName(book) {
  return String(book).replace(/^1 /, 'First ').replace(/^2 /, 'Second ').replace(/^3 /, 'Third ');
}
