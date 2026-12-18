/** The one speech-to-text engine. There is no automatic switch to any other recognizer. */
export const SPEECH_ENGINE = 'vosk' as const;
export type SpeechLocale = 'ru' | 'uk' | 'en';

/** Files are served from public/models; a locale whose file is missing is an explicit error, never a fallback. */
export const VOSK_MODEL_FILES: Readonly<Record<SpeechLocale, string | null>> = {
  ru: 'models/vosk-model-small-ru-0.22.tar.gz',
  en: 'models/vosk-model-small-en-us-0.15.tar.gz',
  uk: 'models/vosk-model-small-uk-v3-nano.tar.gz'
};

export const VOSK_SAMPLE_RATE = 16_000 as const;
