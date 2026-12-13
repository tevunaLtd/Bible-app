import test from "node:test";
import assert from "node:assert/strict";
import {
  contentOf,
  hasTimelineWarning,
  itemDurationMinutes,
  prepareSongArrangement,
  totalServiceMinutes,
} from "../src/lib/servicePlanner.js";

test("service duration helpers total prepared content and allow a fifteen-minute buffer", () => {
  const items = [{ duration_minutes: 25 }, { duration_minutes: "40" }, { duration_minutes: null }];
  assert.equal(itemDurationMinutes(items[1]), 40);
  assert.equal(totalServiceMinutes(items), 65);
  assert.equal(hasTimelineWarning(items, 50), false);
  assert.equal(hasTimelineWarning(items, 49), true);
});

test("content snapshots can be read from JSON columns or malformed legacy text", () => {
  assert.deepEqual(contentOf({ content_json: '{"reference":"John 3:16"}' }), { reference: "John 3:16" });
  assert.deepEqual(contentOf({ content_json: "operator note" }), { text: "operator note" });
  assert.deepEqual(contentOf(null), {});
});

test("service arrangements preserve repeated and reordered sections without changing the master song", () => {
  const song = {
    id: "master-song",
    sections: [
      { id: "v1", type: "verse", title: "Verse 1", text: "first" },
      { id: "c", type: "chorus", title: "Chorus", text: "chorus" },
      { id: "v2", type: "verse", title: "Verse 2", text: "second" },
    ],
  };
  const arrangement = prepareSongArrangement(song, [song.sections[0], song.sections[1], song.sections[2], song.sections[1]]);
  assert.deepEqual(arrangement.map(section => section.id), ["v1", "c", "v2", "c"]);
  assert.deepEqual(song.sections.map(section => section.id), ["v1", "c", "v2"]);
});
