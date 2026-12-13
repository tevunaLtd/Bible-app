// Pure service-planner helpers shared by the planner UI and contract tests.
// These functions deliberately do not depend on React, the API, or browser storage.

export function contentOf(item) {
  const value = item?.content_json;
  if (!value) return {};
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return { text: value }; }
  }
  return value;
}

export function itemDurationMinutes(item) {
  return Math.max(0, Number(item?.duration_minutes || 0));
}

export function totalServiceMinutes(items = []) {
  return items.reduce((total, item) => total + itemDurationMinutes(item), 0);
}

export function hasTimelineWarning(items = [], scheduledMinutes = 0, allowanceMinutes = 15) {
  const planned = Number(scheduledMinutes || 0);
  return planned > 0 && totalServiceMinutes(items) > planned + Number(allowanceMinutes || 0);
}

export function prepareSongArrangement(song, selectedSections = null) {
  const sections = Array.isArray(song?.sections) ? song.sections : [];
  const chosen = Array.isArray(selectedSections) && selectedSections.length
    ? selectedSections
    : sections;
  return chosen.map(section => ({
    id: section.id || null,
    type: section.type || "section",
    title: section.title || section.type || "Section",
    text: section.text || section.lyrics || "",
  }));
}
