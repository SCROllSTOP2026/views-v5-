import { DEFAULT_SETTINGS, STORAGE_KEYS } from './config.js';

export async function getSettings() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.settings);
  return { ...DEFAULT_SETTINGS, ...(result[STORAGE_KEYS.settings] || {}) };
}

export async function saveSettings(partialSettings) {
  const current = await getSettings();
  const merged = { ...current, ...partialSettings };
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: merged });
  return merged;
}

export async function saveRunSummary(summary) {
  const result = await chrome.storage.local.get(STORAGE_KEYS.runHistory);
  const history = Array.isArray(result[STORAGE_KEYS.runHistory]) ? result[STORAGE_KEYS.runHistory] : [];
  history.unshift({ createdAt: new Date().toISOString(), ...summary });
  await chrome.storage.local.set({ [STORAGE_KEYS.runHistory]: history.slice(0, 10) });
}
