const KEY = 'bible_app_songs';

const DEFAULTS = [
  {
    id: 'amazing-grace',
    title: 'Amazing Grace',
    artist: 'John Newton',
    sections: [
      { id: 'v1', label: 'Verse 1', lyrics: "Amazing grace! How sweet the sound\nThat saved a wretch like me!\nI once was lost, but now am found;\nWas blind, but now I see." },
      { id: 'v2', label: 'Verse 2', lyrics: "'Twas grace that taught my heart to fear,\nAnd grace my fears relieved;\nHow precious did that grace appear\nThe hour I first believed." },
      { id: 'v3', label: 'Verse 3', lyrics: "Through many dangers, toils and snares,\nI have already come;\n'Tis grace hath brought me safe thus far,\nAnd grace will lead me home." },
      { id: 'v4', label: 'Verse 4', lyrics: "When we've been there ten thousand years,\nBright shining as the sun,\nWe've no less days to sing God's praise\nThan when we'd first begun." },
    ],
  },
  {
    id: 'how-great-thou-art',
    title: 'How Great Thou Art',
    artist: 'Carl Boberg',
    sections: [
      { id: 'v1', label: 'Verse 1', lyrics: "O Lord my God, when I in awesome wonder\nConsider all the worlds Thy hands have made,\nI see the stars, I hear the rolling thunder,\nThy power throughout the universe displayed." },
      { id: 'c',  label: 'Chorus',  lyrics: "Then sings my soul, my Saviour God, to Thee:\nHow great Thou art, how great Thou art!\nThen sings my soul, my Saviour God, to Thee:\nHow great Thou art, how great Thou art!" },
      { id: 'v2', label: 'Verse 2', lyrics: "When through the woods and forest glades I wander\nAnd hear the birds sing sweetly in the trees,\nWhen I look down from lofty mountain grandeur\nAnd hear the brook and feel the gentle breeze." },
      { id: 'v3', label: 'Verse 3', lyrics: "And when I think that God, His Son not sparing,\nSent Him to die, I scarce can take it in;\nThat on the cross, my burden gladly bearing,\nHe bled and died to take away my sin." },
      { id: 'v4', label: 'Verse 4', lyrics: "When Christ shall come with shout of acclamation\nAnd take me home, what joy shall fill my heart!\nThen I shall bow in humble adoration\nAnd there proclaim, my God, how great Thou art!" },
    ],
  },
  {
    id: 'great-is-thy-faithfulness',
    title: 'Great Is Thy Faithfulness',
    artist: 'Thomas O. Chisholm',
    sections: [
      { id: 'v1', label: 'Verse 1', lyrics: "Great is Thy faithfulness, O God my Father,\nThere is no shadow of turning with Thee;\nThou changest not, Thy compassions, they fail not;\nAs Thou hast been, Thou forever wilt be." },
      { id: 'c',  label: 'Chorus',  lyrics: "Great is Thy faithfulness!\nGreat is Thy faithfulness!\nMorning by morning new mercies I see.\nAll I have needed Thy hand hath provided;\nGreat is Thy faithfulness, Lord, unto me!" },
      { id: 'v2', label: 'Verse 2', lyrics: "Summer and winter and springtime and harvest,\nSun, moon and stars in their courses above\nJoin with all nature in manifold witness\nTo Thy great faithfulness, mercy and love." },
      { id: 'v3', label: 'Verse 3', lyrics: "Pardon for sin and a peace that endureth,\nThine own dear presence to cheer and to guide;\nStrength for today and bright hope for tomorrow,\nBlessings all mine, with ten thousand beside!" },
    ],
  },
  {
    id: 'blessed-assurance',
    title: 'Blessed Assurance',
    artist: 'Fanny Crosby',
    sections: [
      { id: 'v1', label: 'Verse 1', lyrics: "Blessed assurance, Jesus is mine!\nO what a foretaste of glory divine!\nHeir of salvation, purchase of God,\nBorn of His Spirit, washed in His blood." },
      { id: 'c',  label: 'Chorus',  lyrics: "This is my story, this is my song,\nPraising my Saviour all the day long;\nThis is my story, this is my song,\nPraising my Saviour all the day long." },
      { id: 'v2', label: 'Verse 2', lyrics: "Perfect submission, perfect delight,\nVisions of rapture now burst on my sight;\nAngels descending, bring from above\nEchoes of mercy, whispers of love." },
      { id: 'v3', label: 'Verse 3', lyrics: "Perfect submission, all is at rest,\nI in my Saviour am happy and blest;\nWatching and waiting, looking above,\nFilled with His goodness, lost in His love." },
    ],
  },
  {
    id: 'to-god-be-the-glory',
    title: 'To God Be the Glory',
    artist: 'Fanny Crosby',
    sections: [
      { id: 'v1', label: 'Verse 1', lyrics: "To God be the glory, great things He hath taught us,\nGreat things He hath done, and great our rejoicing\nThrough Jesus the Son; but purer, and higher,\nAnd greater will be our wonder, our transport, when Jesus we see." },
      { id: 'c',  label: 'Chorus',  lyrics: "Praise the Lord, praise the Lord,\nLet the earth hear His voice!\nPraise the Lord, praise the Lord,\nLet the people rejoice!\nO come to the Father, through Jesus the Son,\nAnd give Him the glory, great things He hath done." },
    ],
  },
  {
    id: 'what-a-friend',
    title: 'What a Friend We Have in Jesus',
    artist: 'Joseph M. Scriven',
    sections: [
      { id: 'v1', label: 'Verse 1', lyrics: "What a friend we have in Jesus,\nAll our sins and griefs to bear!\nWhat a privilege to carry\nEverything to God in prayer!" },
      { id: 'v2', label: 'Verse 2', lyrics: "Have we trials and temptations?\nIs there trouble anywhere?\nWe should never be discouraged;\nTake it to the Lord in prayer!" },
      { id: 'v3', label: 'Verse 3', lyrics: "Are we weak and heavy laden,\nCumbered with a load of care?\nPrecious Saviour, still our refuge;\nTake it to the Lord in prayer!" },
    ],
  },
  {
    id: 'holy-holy-holy',
    title: 'Holy, Holy, Holy',
    artist: 'Reginald Heber',
    sections: [
      { id: 'v1', label: 'Verse 1', lyrics: "Holy, holy, holy! Lord God Almighty!\nEarly in the morning our song shall rise to Thee;\nHoly, holy, holy, merciful and mighty!\nGod in three Persons, blessèd Trinity!" },
      { id: 'v2', label: 'Verse 2', lyrics: "Holy, holy, holy! All the saints adore Thee,\nCasting down their golden crowns around the glassy sea;\nCherubim and seraphim falling down before Thee,\nWhich wert, and art, and evermore shalt be." },
      { id: 'v3', label: 'Verse 3', lyrics: "Holy, holy, holy! Lord God Almighty!\nAll Thy works shall praise Thy Name, in earth, and sky, and sea;\nHoly, holy, holy; merciful and mighty!\nGod in three Persons, blessèd Trinity!" },
    ],
  },
];

export function getSongs() {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored) return JSON.parse(stored);
    localStorage.setItem(KEY, JSON.stringify(DEFAULTS));
    return DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

export function saveSong(song) {
  const songs = getSongs();
  const idx = songs.findIndex(s => s.id === song.id);
  if (idx >= 0) songs[idx] = song;
  else songs.push(song);
  localStorage.setItem(KEY, JSON.stringify(songs));
  return songs;
}

export function deleteSong(id) {
  const songs = getSongs().filter(s => s.id !== id);
  localStorage.setItem(KEY, JSON.stringify(songs));
  return songs;
}
