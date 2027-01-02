/**
 * Records one spoken answer: it ends by itself when the farmer stops talking. What comes out is 16-bit mono samples at
 * 16 kHz, which the server's speech model reads as they are.
 */

const SAMPLE_RATE = 16_000;
const LONGEST_MS = 30_000;
const TICK_MS = 100;
/** A breath is shorter than this. */
const PAUSE_MS = 1_400;
const NOBODY_MS = 8_000;

export type Verdict = 'wait' | 'done' | 'silent';

/** Told how loud it is now and then; says when the farmer has finished, or that nobody spoke. */
export function createPauseWatch() {
  let began: number | null = null;
  let heardAt: number | null = null;
  let floor = Infinity;
  return (level: number, now: number): Verdict => {
    began ??= now - TICK_MS;
    // The quietest lately: fans and birds are there all the time, a voice comes and goes.
    floor = Math.min(level, floor * 1.01);
    if (level > Math.max(0.012, floor * 3)) heardAt = now;
    if (now - began >= LONGEST_MS) return 'done';
    if (heardAt === null) return now - began >= NOBODY_MS ? 'silent' : 'wait';
    return now - heardAt >= PAUSE_MS ? 'done' : 'wait';
  };
}

// Loudness is measured on the audio thread, every TICK_MS of sound: the 3D farm can hold up the page for so long that a
// timer here misses a whole sentence. Levels that wait for the page are still read in order, each with its own time.
const METER = `registerProcessor('meter', class extends AudioWorkletProcessor {
  sum = 0; count = 0; total = 0;
  process([input]) {
    const samples = input[0];
    if (!samples) return true;
    for (const v of samples) this.sum += v * v;
    this.count += samples.length;
    this.total += samples.length;
    if (this.count >= sampleRate * ${TICK_MS / 1000}) {
      this.port.postMessage([Math.sqrt(this.sum / this.count), (this.total / sampleRate) * 1000]);
      this.sum = this.count = 0;
    }
    return true;
  }
});`;

async function createMeter(context: AudioContext, onLevel: (level: number, at: number) => void) {
  const url = URL.createObjectURL(new Blob([METER], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  const meter = new AudioWorkletNode(context, 'meter');
  meter.port.onmessage = ({ data: [level, at] }: MessageEvent<[number, number]>) => onLevel(level, at);
  // It puts out silence; a browser may leave out what leads nowhere.
  meter.connect(context.destination);
  return meter;
}

export const canRecord = () =>
  typeof window !== 'undefined' &&
  typeof MediaRecorder !== 'undefined' &&
  typeof AudioContext !== 'undefined' &&
  typeof AudioWorkletNode !== 'undefined' &&
  typeof OfflineAudioContext !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia);

async function samplesOf(recording: Blob): Promise<Int16Array> {
  // Decoding in a context of this rate also brings the sound to it.
  const sound = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await recording.arrayBuffer());
  const channels = Array.from({ length: sound.numberOfChannels }, (_, at) => sound.getChannelData(at));
  const out = new Int16Array(Math.min(sound.length, (LONGEST_MS / 1000 + 1) * SAMPLE_RATE));
  for (let i = 0; i < out.length; i += 1) {
    const value = channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length;
    out[i] = Math.max(-1, Math.min(1, value)) * 32_767;
  }
  return out;
}

export interface Recording {
  /** The samples, or null when nobody spoke or it was cancelled. Fails when the microphone is blocked. */
  done: Promise<Int16Array | null>;
  /** Ends it now and uses what was said. */
  stop: () => void;
  cancel: () => void;
}

export function record(): Recording {
  let finish: (use: boolean) => void = () => {};
  const ended = new Promise<boolean>((resolve) => (finish = resolve));

  const run = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const context = new AudioContext();
    let timer: number | undefined;
    try {
      const recorder = new MediaRecorder(stream);
      const parts: Blob[] = [];
      recorder.ondataavailable = (event) => parts.push(event.data);
      const closed = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => reject(new Error('The recording failed'));
      });
      recorder.start();
      void context.resume();
      const watch = createPauseWatch();
      const meter = await createMeter(context, (level, at) => {
        const verdict = watch(level, at);
        if (verdict !== 'wait') finish(verdict === 'done');
      });
      context.createMediaStreamSource(stream).connect(meter);
      // Sound that never starts (a context the browser keeps asleep) has no levels to end by.
      timer = window.setTimeout(() => finish(true), LONGEST_MS);
      // The microphone may also be taken away: a call comes in, or it is unplugged.
      const use = await Promise.race([ended, closed.then(() => true)]);
      if (recorder.state !== 'inactive') recorder.stop();
      await closed;
      return use ? await samplesOf(new Blob(parts, { type: recorder.mimeType })) : null;
    } finally {
      window.clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
    }
  };

  return { done: run(), stop: () => finish(true), cancel: () => finish(false) };
}
