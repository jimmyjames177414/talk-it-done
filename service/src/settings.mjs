// The few things of config.json that are a matter of taste, each with a default. docs/settings.md has all of them, scripts/settings shows and changes them.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const CONFIG = process.env.TALK_IT_DONE_CONFIG || join(homedir(), '.config/talk-it-done/config.json');
export const DEFAULTS = { wakeWord: 'computer', wakeWords: ['computer', 'alexa', 'echo', 'amazon', 'ziggy'], hours: { from: '07:00', to: '23:00' }, notify: 'all', quietHours: null, defaultSession: null, aliases: {} };
export const NOTIFY = ['all', 'finished', 'attention', 'silent'];
export const isTime = t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t), isWord = w => typeof w === 'string' && /^[a-z][a-z -]{1,30}$/i.test(w);

// c: what stands in config.json. What is missing or cannot be right becomes the default
export function settings(c = {}) {
  const word = isWord(c?.wakeWord) ? c.wakeWord.toLowerCase().trim() : DEFAULTS.wakeWord, words = Array.isArray(c?.wakeWords) && c.wakeWords.every(isWord) ? c.wakeWords : DEFAULTS.wakeWords;
  return {
    wakeWord: word, wakeWords: [...new Set([word, ...words.map(w => w.toLowerCase())])],        // none of these is ever spoken, or an answer could wake a speaker
    // For the calls of the page in the browser. With Home Assistant its own settings hold instead
    notify: NOTIFY.includes(c?.notify) ? c.notify : DEFAULTS.notify, quietHours: isTime(c?.quietHours?.from) && isTime(c?.quietHours?.to) && c.quietHours.from !== c.quietHours.to ? { from: c.quietHours.from, to: c.quietHours.to } : DEFAULTS.quietHours,
    hours: isTime(c?.hours?.from) && isTime(c?.hours?.to) && c.hours.from < c.hours.to ? { from: c.hours.from, to: c.hours.to } : DEFAULTS.hours,
  };
}
export const readSettings = (file = CONFIG) => { try { return settings(JSON.parse(readFileSync(file, 'utf8'))); } catch { return settings(); } };
export const clockHour = t => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;       // "06:45" -> 6.75
