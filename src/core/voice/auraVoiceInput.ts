import { createAuraVoice, type AuraVoiceSession, type ModelLike } from './auraVoiceCore';
import { openMicrophoneCapture } from './localVoiceCapture';
import { SPEECH_ENGINE, VOSK_MODEL_FILES, type SpeechLocale } from './speechEngine';
import { loadVoskModel } from './voskRuntime';

export type { AuraVoiceSession };
void SPEECH_ENGINE;

const baseUrl = () => import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;

/** Recognition language follows the app setting, or Ukrainian if it is the device's primary language. */
export const resolveVoiceLocale = (appLocale: 'ru' | 'en' | undefined): SpeechLocale =>
  appLocale === 'en' ? 'en' : typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('uk') ? 'uk' : 'ru';

export const auraVoice = createAuraVoice({
  isSupported: () => typeof window !== 'undefined' && typeof WebAssembly === 'object' && typeof Worker === 'function' && 'AudioWorkletNode' in window && Boolean(navigator.mediaDevices?.getUserMedia),
  modelUrl: locale => { const file = VOSK_MODEL_FILES[locale]; return file ? `${baseUrl()}${file}` : null; },
  loadModel: url => loadVoskModel(url) as unknown as Promise<ModelLike>,
  openCapture: openMicrophoneCapture,
  announce: name => window.dispatchEvent(new Event(name))
});
