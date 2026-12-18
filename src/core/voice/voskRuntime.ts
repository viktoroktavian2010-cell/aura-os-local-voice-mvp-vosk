import type { Model } from 'vosk-browser';

/** The only module that touches vosk-browser. Loaded lazily: the WASM bundle is ~6 MB. */
const models = new Map<string, Promise<Model>>();

export function loadVoskModel(url: string): Promise<Model> {
  let pending = models.get(url);
  if (!pending) {
    pending = import('vosk-browser').then(({ createModel }) => createModel(url, -1));
    pending.catch(() => models.delete(url)); // a failed load may be retried
    models.set(url, pending);
  }
  return pending;
}

export function releaseVoskModels(): void {
  for (const pending of models.values()) void pending.then(model => model.terminate(), () => undefined);
  models.clear();
}
