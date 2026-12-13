// Shared song/hymn presentation contract.
// A library record is a song; a presentation record is one selected lyrics
// section in its prepared singing arrangement.

function sectionValue(section, index) {
  const label = String(section?.label || section?.name || `Verse ${index + 1}`).trim();
  const type = String(section?.section_type || section?.type || label.split(/\s+/)[0] || 'verse').toLowerCase();
  const lyrics = String(section?.lyrics ?? section?.text ?? section?.content ?? '').replace(/\r\n/g, '\n');
  return {
    id: String(section?.id || `section-${index + 1}`),
    label,
    sectionType: type,
    lyrics,
  };
}

function arrangementEntry(item, index) {
  return {
    sectionId: item?.section_id || item?.sectionId || null,
    sectionIndex: Number.isInteger(Number(item?.sectionIndex)) ? Number(item.sectionIndex) : index,
    repeatNumber: Number(item?.repeat_number || item?.repeatNumber || 1),
  };
}

export function isSongPresentation(content) {
  return Boolean(content && ['song', 'hymn'].includes(content.type) && Array.isArray(content.slides));
}

export function buildSongPresentation(song = {}, type = 'song', source = 'library') {
  const sectionsInput = Array.isArray(song.sections) && song.sections.length
    ? song.sections
    : [{ id: 'section-1', label: 'Verse 1', lyrics: song.lyrics || song.first_line || '' }];
  const sections = sectionsInput.map(sectionValue);
  const sectionById = new Map(sections.map(section => [section.id, section]));
  const sequenceInput = Array.isArray(song.sequence) && song.sequence.length
    ? song.sequence.map(arrangementEntry)
    : sections.map((section, index) => ({ sectionId: section.id, sectionIndex: index, repeatNumber: 1 }));
  const slides = sequenceInput.map((entry, index) => {
    const section = sectionById.get(String(entry.sectionId)) || sections[entry.sectionIndex] || sections[0];
    const sectionId = section.id;
    const slideId = `${song.id || 'song'}:slide:${index + 1}:${sectionId}`;
    return {
      id: slideId,
      slideId,
      type,
      songId: song.id || null,
      title: song.title || song.name || 'Untitled song',
      artist: song.artist || song.author || song.composer || null,
      subtitle: song.artist || song.author || (song.hymn_number ? `Hymn ${song.hymn_number}` : 'Worship library'),
      hymnNumber: song.hymn_number || song.hymnNumber || null,
      sectionId,
      sectionLabel: section.label,
      sectionType: section.sectionType,
      lyrics: section.lyrics,
      text: section.lyrics,
      slideIndex: index,
      slideNumber: index + 1,
      arrangementPosition: index + 1,
      arrangementLength: sequenceInput.length,
      repeatNumber: entry.repeatNumber,
      source,
    };
  });
  return {
    id: String(song.id || `song-${Date.now()}`),
    type,
    songId: song.id || null,
    title: song.title || song.name || 'Untitled song',
    artist: song.artist || song.author || song.composer || null,
    subtitle: song.artist || song.author || (song.hymn_number ? `Hymn ${song.hymn_number}` : 'Worship library'),
    hymnNumber: song.hymn_number || song.hymnNumber || null,
    sections,
    slides,
    selectedSlideIndex: 0,
    source,
    song,
  };
}

export function selectedSongSlide(content) {
  if (!isSongPresentation(content)) return null;
  const index = Math.max(0, Math.min(Number(content.selectedSlideIndex || 0), content.slides.length - 1));
  return content.slides[index] || null;
}

export function selectSongSlide(content, index) {
  if (!isSongPresentation(content)) return content;
  const nextIndex = Math.max(0, Math.min(Number(index), content.slides.length - 1));
  return { ...content, selectedSlideIndex: nextIndex };
}

export function audienceSongSlide(content, index = content?.selectedSlideIndex || 0) {
  if (!isSongPresentation(content)) return content;
  const slide = content.slides[Math.max(0, Math.min(Number(index), content.slides.length - 1))];
  if (!slide) return content;
  return {
    ...slide,
    id: slide.slideId,
    type: 'song',
    presentationType: content.type,
    songType: content.type,
    arrangementSlides: content.slides,
    songTitle: content.title,
    artist: content.artist,
    text: slide.lyrics,
    lyrics: slide.lyrics,
  };
}

