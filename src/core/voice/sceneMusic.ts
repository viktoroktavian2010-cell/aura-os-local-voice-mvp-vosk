type MusicScene = 'greeting' | 'breathing';

let activeScene: MusicScene | null = null;
let activeAudio: HTMLAudioElement | null = null;
let greetingFailsafe: ReturnType<typeof setTimeout> | undefined;

function clearCurrent(): void {
  clearTimeout(greetingFailsafe);
  greetingFailsafe = undefined;
  if (activeAudio) {
    activeAudio.pause();
    activeAudio.currentTime = 0;
    activeAudio = null;
  }
  activeScene = null;
}

export function startSceneMusic(scene: MusicScene): void {
  if (activeScene === scene && activeAudio && !activeAudio.paused) return;
  clearCurrent();
  if (typeof window === 'undefined' || typeof window.Audio !== 'function') return;

  const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
  const audio = new Audio(`${base}audio/aura-hypno-bg.mp3`);
  activeScene = scene;
  activeAudio = audio;
  audio.loop = true;
  audio.volume = scene === 'greeting' ? 0.12 : 0.16;
  audio.addEventListener('error', () => { if (activeAudio === audio) clearCurrent(); }, { once: true });
  if (scene === 'greeting') {
    // A greeting is short; never allow a failed/missing speech end event to leave music running.
    greetingFailsafe = setTimeout(() => stopSceneMusic('greeting'), 60_000);
  }
  void audio.play().catch(() => { if (activeAudio === audio) clearCurrent(); });
}

export function stopSceneMusic(scene?: MusicScene): void {
  if (scene && activeScene !== scene) return;
  clearCurrent();
}

if (typeof window !== 'undefined') {
  window.addEventListener('aura:assistant-audio-end', () => stopSceneMusic('greeting'));
  window.addEventListener('aura:stop-voice-playback', () => stopSceneMusic('greeting'));
  window.addEventListener('pagehide', () => stopSceneMusic());
}
