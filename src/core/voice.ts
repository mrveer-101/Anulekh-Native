/**
 * core/voice — one small voice layer for the "Ask AI" voice booking flow.
 *
 *  - `playPrompt(key, lang)`: speaks a fixed prompt in the app language (English / Hindi /
 *    Gujarati). Uses a pre-recorded natural female clip when one is bundled in
 *    `voiceClips.ts`, otherwise the best female voice the device offers.
 *  - `speak(text, locale)`: free text (names, dates, venues) — always read with the device voice.
 *  - `normalizeAnswer(field, text)`: asks the backend (Gemini, tiny call) to fix speech-to-text
 *    mistakes such as "iron digital zon bopal" → "iON Digital Zone Bopal". Never throws;
 *    resolves to the original text when the server is slow or unavailable.
 *
 * Answers are always kept in English; only the prompts change language.
 */
import * as Speech from 'expo-speech';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { apiClient } from '@/services/api/client';
import { getCurrentLanguage, type LanguageType } from '@/core/translation';
import { VOICE_CLIPS } from '@/core/voiceClips';
import PROMPT_TEXTS from '@/core/voicePrompts.json';

export type PromptKey = keyof typeof PROMPT_TEXTS.English;

/** Device-TTS locale per app language. */
export const VOICE_LOCALE: Record<LanguageType, string> = {
  English: 'en-IN',
  Hindi: 'hi-IN',
  Gujarati: 'gu-IN',
};

/** Prompt texts (voicePrompts.json). scripts/generate-voice-clips.mjs records exactly these. */
export const PROMPTS: Record<LanguageType, Record<PromptKey, string>> = PROMPT_TEXTS;

/** Device-TTS locale of the language chosen in the Account tab. */
export const currentLocale = () => VOICE_LOCALE[getCurrentLanguage()];

/** A prompt in the app language with {placeholders} filled in (names etc. stay as given). */
export function phrase(key: PromptKey, vars: Record<string, string | number> = {}, lang = getCurrentLanguage()) {
  let text = PROMPTS[lang]?.[key] || PROMPTS.English[key];
  for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text.replace(/\s{2,}/g, ' ').replace(/\s+([.,?!।])/g, '$1').trim();
}

/** Recorded clip for an exact fixed prompt text, if one was bundled. */
function clipFor(text: string): number | undefined {
  for (const lang of Object.keys(VOICE_CLIPS) as LanguageType[]) {
    const key = (Object.keys(PROMPTS[lang]) as PromptKey[]).find((k) => PROMPTS[lang][k] === text);
    if (key && VOICE_CLIPS[lang]?.[key]) return VOICE_CLIPS[lang]![key];
  }
  return undefined;
}

/** Words that mean "yes" in any of the three languages (checked on lower-cased speech). */
export const YES_WORDS = ['yes', 'yeah', 'confirm', 'submit', 'correct', 'ok', 'okay', 'haan', 'han', 'ha', 'ji', 'हाँ', 'हां', 'जी', 'હા', 'હાં'];

export const isYes = (text: string) => {
  const words = text.toLowerCase().split(/[\s,.!?]+/);
  return YES_WORDS.some((w) => words.includes(w));
};

/** Exam words that speech recognisers often mishear; passed as `contextualStrings`. */
export const SPEECH_HINTS = [
  'UPSC', 'GPSC', 'SSC', 'JEE', 'NEET', 'CUET', 'GATE', 'CAT', 'NET', 'CBSE', 'GSEB',
  'University', 'Competitive', 'Government', 'School',
  'iON Digital Zone', 'TCS iON', 'Ahmedabad', 'Gandhinagar', 'Vadodara', 'Surat', 'Rajkot', 'Bopal',
];

// ---------------------------------------------------------------------------
// Playback
// ---------------------------------------------------------------------------

let player: AudioPlayer | null = null;
let playerSub: { remove: () => void } | null = null;
const voiceCache: Record<string, string | undefined | null> = {};

/** Names of known female system voices (Android / iOS / Windows / Chrome). */
const FEMALE_HINTS = /female|woman|veena|isha|lekha|heera|neerja|swara|kalpana|dhwani|ena|ahp|cxx|hif|gua|google/i;
const MALE_HINTS = /male|man\b|rishi|ravi|hemant|prabhat|madhur|niranjan|end-|aha|guc|-x-hid/i;

/** Picks the most natural-sounding female voice for a locale (cached). Undefined = system default. */
async function pickVoice(locale: string): Promise<string | undefined> {
  if (locale in voiceCache) return voiceCache[locale] ?? undefined;
  let chosen: string | undefined;
  try {
    const prefix = locale.slice(0, 2).toLowerCase();
    const voices = (await Speech.getAvailableVoicesAsync()).filter((v) =>
      v.language?.toLowerCase().replace('_', '-').startsWith(prefix)
    );
    const score = (v: Speech.Voice) => {
      const id = `${v.name} ${v.identifier}`;
      let s = 0;
      if (v.language?.replace('_', '-').toLowerCase() === locale.toLowerCase()) s += 4;
      if (FEMALE_HINTS.test(id) && !/\bmale\b/i.test(id)) s += 3;
      if (MALE_HINTS.test(id)) s -= 5;
      if (String(v.quality) === 'Enhanced') s += 2;
      if (/network|natural|neural|online/i.test(id)) s += 1;
      return s;
    };
    chosen = voices.sort((a, b) => score(b) - score(a))[0]?.identifier;
  } catch {
    chosen = undefined;
  }
  // Browsers load their voice list late; only remember a result once a voice was found.
  if (chosen) voiceCache[locale] = chosen;
  return chosen;
}

/** Stops any clip or TTS that is currently playing (its `onEnd` is not called). */
export function stopVoice() {
  generation++;
  try { Speech.stop(); } catch {}
  try {
    playerSub?.remove();
    player?.remove();
  } catch {}
  player = null;
  playerSub = null;
}

/**
 * Each new utterance bumps this counter; a finished/stopped older utterance then no longer
 * calls its `onEnd` (so stopping a prompt never starts the microphone by accident).
 */
let generation = 0;
const onceForCurrent = (onEnd?: () => void) => {
  const mine = ++generation;
  return () => { if (mine === generation) { generation++; onEnd?.(); } };
};

/**
 * Speaks text: the recorded natural clip when the text is a fixed prompt, otherwise the device's
 * best female voice for `locale` (default: the app language). Calls `onEnd` once when finished.
 */
export async function speak(text: string, locale = currentLocale(), onEnd?: () => void) {
  stopVoice();
  const finish = onceForCurrent(onEnd);
  const clip = clipFor(text);
  if (clip) {
    try {
      const p = createAudioPlayer(clip);
      player = p;
      playerSub = p.addListener('playbackStatusUpdate', (st) => {
        if (st.didJustFinish) finish();
      });
      p.play();
      return;
    } catch {
      // fall through to device TTS
    }
  }
  const voice = await pickVoice(locale);
  try {
    Speech.speak(text, { language: locale, voice, pitch: 1.0, rate: 0.95, onDone: finish, onError: finish });
  } catch {
    finish();
  }
}

/** Speaks a fixed prompt in the given app language (recorded clip when bundled). */
export function playPrompt(key: PromptKey, lang: LanguageType = getCurrentLanguage(), onEnd?: () => void) {
  return speak(PROMPTS[lang][key], VOICE_LOCALE[lang], onEnd);
}

// ---------------------------------------------------------------------------
// AI correction of speech-to-text answers
// ---------------------------------------------------------------------------

/**
 * Sends a heard answer to the backend for spelling/name correction (English output).
 * Resolves to the corrected value, or the original text after 4 s / on any error.
 */
export async function normalizeAnswer(field: 'subject' | 'venue', text: string): Promise<string> {
  const original = text.trim();
  if (original.length < 3) return original;
  const timeout = new Promise<string>((resolve) => setTimeout(() => resolve(original), 4000));
  const request = apiClient<{ value?: string }>('/api/ai/normalize-answer', {
    method: 'POST',
    body: JSON.stringify({ field, text: original }),
  }).then(({ data }) => (data?.value?.trim() ? data.value.trim() : original));
  return Promise.race([request, timeout]);
}
