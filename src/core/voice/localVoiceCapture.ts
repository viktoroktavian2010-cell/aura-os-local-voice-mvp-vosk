export interface CaptureHandle { stop(): void }

/** Browser-only microphone path. Frames are 20 ms of mono Float32 PCM at 16 kHz; no audio is stored or sent anywhere. */
export async function openMicrophoneCapture(sink: (frame: Float32Array) => void): Promise<CaptureHandle> {
  if (!navigator.mediaDevices?.getUserMedia || !('AudioWorkletNode' in window)) throw new Error('capture-unsupported');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: {
    channelCount: { ideal: 1 }, sampleRate: { ideal: 16_000 },
    echoCancellation: true, noiseSuppression: true, autoGainControl: true
  } });
  let context: AudioContext | null = null;
  try {
    context = new AudioContext();
    const base = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : `${import.meta.env.BASE_URL}/`;
    await context.audioWorklet.addModule(`${base}voice-capture-worklet.js`);
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'voice-pcm-resampler', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    const mute = context.createGain();
    mute.gain.value = 0;
    node.port.onmessage = event => { if (event.data instanceof Float32Array) sink(event.data); };
    source.connect(node); node.connect(mute); mute.connect(context.destination);
    await context.resume();
    const live = context;
    return { stop() { node.port.close(); source.disconnect(); node.disconnect(); mute.disconnect(); stream.getTracks().forEach(track => track.stop()); void live.close(); } };
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    void context?.close();
    throw error;
  }
}
