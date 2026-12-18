import { VoicePipeline, type RecognizerLike } from './localVoicePipeline';
import { VOICE_FORMAT } from './voiceContract';
import type { CaptureHandle } from './localVoiceCapture';
import type { SpeechLocale } from './speechEngine';

export interface AuraVoiceSession {
  locale: SpeechLocale;
  /** Live recognizer text for display; it is not executed. */
  onInterim?: (text: string) => void;
  /** The recognizer's exact final text, delivered once per session. */
  onTranscript: (text: string) => void;
  onError: (message: string) => void;
  /** Model loading and similar engine states; never a transcript and never a usage hint. */
  onStatus?: (message: string) => void;
  /** Always called exactly once when the session is over (result, error or manual stop). */
  onEnd: () => void;
}
export interface ModelLike { KaldiRecognizer: new (sampleRate: number) => RecognizerLike }
export interface VoiceDeps {
  isSupported(): boolean;
  modelUrl(locale: SpeechLocale): string | null;
  loadModel(url: string): Promise<ModelLike>;
  openCapture(sink: (frame: Float32Array) => void): Promise<CaptureHandle>;
  announce?(name: 'aura:speech-start' | 'aura:speech-end'): void;
}
export const VOICE_TIMING = { noSpeechMs: 8_000, maxUtteranceMs: 30_000, finalWaitMs: 1_500 } as const;

const explainCapture = (error: unknown): string => {
  if (error instanceof Error && error.message === 'capture-unsupported') return 'Локальный захват требует HTTPS/localhost и браузер с поддержкой AudioWorklet.';
  if (error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')) return 'Доступ к микрофону запрещён. Разрешите микрофон для этого сайта в настройках браузера.';
  if (error instanceof DOMException && (error.name === 'NotFoundError' || error.name === 'OverconstrainedError')) return 'Микрофон не найден. Проверьте подключение и выбранное устройство ввода.';
  return 'Не удалось запустить микрофон. Проверьте подключение и разрешения браузера.';
};

/** Single local recognizer for the whole app. Starting a session always stops the previous one. */
export function createAuraVoice(deps: VoiceDeps, timing: { noSpeechMs: number; maxUtteranceMs: number; finalWaitMs: number } = VOICE_TIMING) {
  let current: { finish: () => void; requestStop: () => void } | null = null;

  async function start(session: AuraVoiceSession): Promise<boolean> {
    if (!deps.isSupported()) { session.onError('Локальное распознавание речи не поддерживается этим браузером (нужны WebAssembly, Web Worker и AudioWorklet). Используйте текстовый ввод в разделе «Голос».'); session.onEnd(); return false; }
    const url = deps.modelUrl(session.locale);
    if (!url) { session.onError(`Для языка «${session.locale}» нет локальной модели распознавания. Автоматического переключения на другой язык нет.`); session.onEnd(); return false; }
    stop();

    let ended = false, delivered = false, failed = false, latest = '';
    let capture: CaptureHandle | null = null;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const clearTimers = () => { timers.splice(0).forEach(clearTimeout); };
    const pipeline: VoicePipeline = new VoicePipeline({
      onPartial: text => { latest = text; clearNoSpeech(); session.onInterim?.(text); },
      onFinal: text => { latest = text; deliver(text); finish(); },
      onError: message => { failed = true; session.onError(message); finish(); }
    });
    let noSpeech: ReturnType<typeof setTimeout> | undefined;
    const clearNoSpeech = () => { if (noSpeech) { clearTimeout(noSpeech); noSpeech = undefined; } };
    const deliver = (text: string) => { const exact = text.trim(); if (delivered || !exact) return; delivered = true; session.onTranscript(exact); };
    const finish = () => {
      if (ended) return;
      ended = true;
      clearNoSpeech(); clearTimers();
      if (!failed && !delivered && latest) deliver(latest);
      capture?.stop(); capture = null;
      pipeline.dispose();
      if (current === handle) current = null;
      deps.announce?.('aura:speech-end');
      session.onEnd();
    };
    const requestStop = () => {
      if (ended) return;
      clearNoSpeech();
      pipeline.finish();
      timers.push(setTimeout(finish, timing.finalWaitMs));
    };
    const handle = { finish, requestStop };
    current = handle;

    try {
      deps.announce?.('aura:speech-start');
      // Open the microphone first, inside the user gesture; frames queue until the model is ready.
      capture = await deps.openCapture(frame => pipeline.pushFrame(frame));
      if (ended) { capture.stop(); capture = null; return false; }
    } catch (error) {
      failed = true; session.onError(explainCapture(error)); finish(); return false;
    }
    noSpeech = setTimeout(() => { if (!latest && !ended) { failed = true; session.onError('Речь не распознана. Проверьте микрофон и произнесите команду ещё раз.'); finish(); } }, timing.noSpeechMs);
    timers.push(setTimeout(requestStop, timing.maxUtteranceMs));

    void (async () => {
      try {
        session.onStatus?.('Загружаю локальную модель распознавания…');
        const model = await deps.loadModel(url);
        if (ended) return;
        pipeline.attach(new model.KaldiRecognizer(VOICE_FORMAT.sampleRate)); // one argument: no grammar, no hints
        session.onStatus?.('');
      } catch (error) {
        failed = true; session.onError(`Не удалось загрузить локальную модель распознавания${error instanceof Error && error.message ? `: ${error.message}` : '.'}`); finish();
      }
    })();
    return true;
  }

  function stop(): void { current?.requestStop(); }
  return { start, stop, isListening: () => current !== null, isSupported: () => deps.isSupported() };
}
