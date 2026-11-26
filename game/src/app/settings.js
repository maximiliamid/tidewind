// Player settings and best results, kept in this browser's localStorage when it is available. Every read and
// write is guarded: a private window or blocked storage simply means nothing is remembered.

const SETTINGS_KEY = 'tidewind.settings.v1';
const RESULTS_KEY = 'tidewind.results.v1';

function readJson(key) {
  try {
    const text = window.localStorage.getItem(key);
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function writeJson(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** Loads settings, falling back to defaults (and to the system's reduced-motion preference). */
export function loadSettings() {
  const prefersReducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const defaults = { graphics: 'high', aircraft: 'mig-23mld', showFps: false, invertPitch: false, assist: true, reduceMotion: prefersReducedMotion, mouseSensitivity: 1, volume: 0.7 };
  const saved = readJson(SETTINGS_KEY);
  // Settings saved before there was a choice of aircraft belong to Skerry pilots, whose records are the Skerry's.
  if (saved && !('aircraft' in saved)) saved.aircraft = 'skerry-tw7';
  return { ...defaults, ...(saved ?? {}) };
}

export function saveSettings(settings) {
  return writeJson(SETTINGS_KEY, settings);
}

/** Best result per mission id: { score, time, grade, medal, date }. */
export function loadBestResults() {
  return readJson(RESULTS_KEY) ?? {};
}

/** Records a finished run if it beats the stored best; returns { best, improved }. */
export function recordResult(missionId, result) {
  const all = loadBestResults();
  const previous = all[missionId];
  const improved = !previous || result.score > previous.score;
  if (improved) {
    all[missionId] = result;
    writeJson(RESULTS_KEY, all);
  }
  return { best: improved ? result : previous, improved };
}
