import test from 'node:test';
import assert from 'node:assert/strict';
import {
  audienceSongSlide,
  buildSongPresentation,
  selectSongSlide,
  selectedSongSlide,
} from '../src/lib/presentationContent.js';

const amazingGrace = {
  id: 'amazing-grace',
  title: 'Amazing Grace',
  artist: 'John Newton',
  sections: [
    { id: 'v1', label: 'Verse 1', lyrics: 'Amazing grace! How sweet the sound\nThat saved a wretch like me!' },
    { id: 'c', label: 'Chorus', lyrics: 'How sweet the sound\nThat saved a wretch like me!' },
    { id: 'v2', label: 'Verse 2', lyrics: "'Twas grace that taught my heart to fear" },
  ],
  sequence: [
    { section_id: 'v1' },
    { section_id: 'c' },
    { section_id: 'v2' },
    { section_id: 'c', repeat_number: 2 },
  ],
};

test('builds stable individual lyrics slides from the singing arrangement', () => {
  const presentation = buildSongPresentation(amazingGrace);
  assert.equal(presentation.slides.length, 4);
  assert.deepEqual(presentation.slides.map(slide => slide.sectionLabel), ['Verse 1', 'Chorus', 'Verse 2', 'Chorus']);
  assert.equal(presentation.slides[0].lyrics, 'Amazing grace! How sweet the sound\nThat saved a wretch like me!');
  assert.notEqual(presentation.slides[1].slideId, presentation.slides[3].slideId);
  assert.equal(presentation.slides[3].repeatNumber, 2);
});

test('selected slide stays in the editor while the audience receives only that slide', () => {
  const presentation = selectSongSlide(buildSongPresentation(amazingGrace), 2);
  assert.equal(selectedSongSlide(presentation).sectionLabel, 'Verse 2');
  const audience = audienceSongSlide(presentation);
  assert.equal(audience.type, 'song');
  assert.equal(audience.sectionLabel, 'Verse 2');
  assert.equal(audience.lyrics, "'Twas grace that taught my heart to fear");
  assert.equal(audience.text, audience.lyrics);
  assert.equal(audience.arrangementSlides.length, 4);
});
