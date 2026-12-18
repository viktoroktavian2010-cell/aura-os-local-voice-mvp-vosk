import { VOICE_FORMAT } from './voiceContract';

/** 100 ms of 16 kHz mono float PCM = five 20 ms worklet frames. */
export const BATCH_SAMPLES = VOICE_FORMAT.samplesPerFrame * 5;

export interface RecognizerLike {
  on(event: 'result' | 'partialresult' | 'error', listener: (message: any) => void): void;
  acceptWaveformFloat(buffer: Float32Array, sampleRate: number): void;
  retrieveFinalResult(): void;
  remove(): void;
}
export interface PipelineHandlers {
  onPartial(text: string): void;
  onFinal(text: string): void;
  onError(message: string): void;
}

/**
 * PCM frames in, recognizer text out. Every sample goes to the recognizer: there is no VAD,
 * no energy gate and no drop. Frames that arrive before the model is ready are queued in order.
 */
export class VoicePipeline {
  private recognizer: RecognizerLike | null = null;
  private queue: Float32Array[] = [];
  private batch = new Float32Array(BATCH_SAMPLES);
  private fill = 0;
  private closed = false;
  samplesIn = 0;
  samplesSent = 0;

  constructor(private readonly handlers: PipelineHandlers) {}

  attach(recognizer: RecognizerLike): void {
    if (this.closed) { recognizer.remove(); return; }
    this.recognizer = recognizer;
    recognizer.on('partialresult', message => { const text = String(message?.result?.partial ?? '').trim(); if (text) this.handlers.onPartial(text); });
    recognizer.on('result', message => { const text = String(message?.result?.text ?? '').trim(); if (text) this.handlers.onFinal(text); });
    recognizer.on('error', message => this.handlers.onError(String(message?.error ?? 'recognizer error')));
    for (const chunk of this.queue) this.send(chunk);
    this.queue = [];
  }

  pushFrame(frame: Float32Array): void {
    if (this.closed) return;
    if (frame.length !== VOICE_FORMAT.samplesPerFrame) { this.handlers.onError(`Expected ${VOICE_FORMAT.samplesPerFrame} samples per frame; received ${frame.length}.`); return; }
    this.samplesIn += frame.length;
    this.batch.set(frame, this.fill);
    this.fill += frame.length;
    if (this.fill === BATCH_SAMPLES) { this.emit(this.batch); this.batch = new Float32Array(BATCH_SAMPLES); this.fill = 0; }
  }

  /** Sends the partial batch, then asks the recognizer for its final result. Nothing is discarded. */
  finish(): void {
    if (this.fill > 0) { this.emit(this.batch.slice(0, this.fill)); this.batch = new Float32Array(BATCH_SAMPLES); this.fill = 0; }
    this.recognizer?.retrieveFinalResult();
  }

  dispose(): void {
    this.closed = true;
    this.queue = [];
    this.recognizer?.remove();
    this.recognizer = null;
  }

  private emit(chunk: Float32Array): void {
    if (this.recognizer) this.send(chunk);
    else this.queue.push(chunk.slice());
  }
  private send(chunk: Float32Array): void {
    this.samplesSent += chunk.length;
    this.recognizer?.acceptWaveformFloat(chunk, VOICE_FORMAT.sampleRate);
  }
}
