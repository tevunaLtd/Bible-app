const KEY = 'bible_app_schedule';

export function getSchedule() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

export function saveSchedule(items) {
  localStorage.setItem(KEY, JSON.stringify(items));
}
