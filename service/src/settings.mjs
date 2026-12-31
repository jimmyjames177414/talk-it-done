// The few things of config.json that are a matter of taste, each with a default. docs/settings.md has all of them, scripts/settings shows and changes them.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const CONFIG = process.env.TALK_IT_DONE_CONFIG || join(homedir(), '.config/talk-it-done/config.json');
export const DEFAULTS = { wakeWord: 'computer', wakeWords: ['computer', 'alexa', 'echo', 'amazon', 'ziggy'], hours: { from: '07:00', to: '23:00' }, defaultSession: null, aliases: {} };
export const isTime = t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t), isWord = w => typeof w === 'string' && /^[a-z][a-z -]{1,30}$/i.test(w);

// c: what stands in config.json. What is missing or cannot be right becomes the default
export function settings(c = {}) {
  const word = isWord(c?.wakeWord) ? c.wakeWord.toLowerCase().trim() : DEFAULTS.wakeWord, words = Array.isArray(c?.wakeWords) && c.wakeWords.every(isWord) ? c.wakeWords : DEFAULTS.wakeWords;
  return {
    wakeWord: word, wakeWords: [...new Set([word, ...words.map(w => w.toLowerCase())])],        // none of these is ever spoken, or an answer could wake a speaker
    hours: isTime(c?.hours?.from) && isTime(c?.hours?.to) && c.hours.from < c.hours.to ? { from: c.hours.from, to: c.hours.to } : DEFAULTS.hours,
  };
}
export const readSettings = (file = CONFIG) => { try { return settings(JSON.parse(readFileSync(file, 'utf8'))); } catch { return settings(); } };
export const clockHour = t => Number(t.slice(0, 2)) + Number(t.slice(3)) / 60;       // "06:45" -> 6.75
