/** Frame layout: play time in server ms (float64), sample rate (uint32), then 16-bit stereo samples. */
const HEADER_BYTES = 12;

export const encodeLiveFrame = (playAt: number, sampleRate: number, left: Float32Array, right: Float32Array) => {
  const frame = new ArrayBuffer(HEADER_BYTES + left.length * 4);
  const header = new DataView(frame);
  header.setFloat64(0, playAt, true);
  header.setUint32(8, sampleRate, true);
  const samples = new Int16Array(frame, HEADER_BYTES);
  for (let i = 0; i < left.length; i++) {
    samples[i * 2] = Math.max(-1, Math.min(1, left[i])) * 32767;
    samples[i * 2 + 1] = Math.max(-1, Math.min(1, right[i])) * 32767;
  }
  return frame;
};

export const decodeLiveFrame = (frame: ArrayBuffer) => {
  if (frame.byteLength <= HEADER_BYTES || (frame.byteLength - HEADER_BYTES) % 4 !== 0) return null;
  const header = new DataView(frame);
  const samples = new Int16Array(frame, HEADER_BYTES);
  const left = new Float32Array(samples.length / 2);
  const right = new Float32Array(samples.length / 2);
  for (let i = 0; i < left.length; i++) {
    left[i] = samples[i * 2] / 32767;
    right[i] = samples[i * 2 + 1] / 32767;
  }
  return { playAt: header.getFloat64(0, true), sampleRate: header.getUint32(8, true), left, right };
};

const VOICE_RATE = 16000;

/** A voice on the call: 0 instead of a play time, which the server swaps for the speaker's number below 0, then one channel at about 16 kHz, a sixth of the size of live sound. */
export const encodeVoiceFrame = (sampleRate: number, sound: Float32Array) => {
  const step = Math.max(1, Math.floor(sampleRate / VOICE_RATE));
  const length = Math.floor(sound.length / step);
  const frame = new ArrayBuffer(HEADER_BYTES + length * 2);
  new DataView(frame).setUint32(8, Math.round(sampleRate / step), true);
  const samples = new Int16Array(frame, HEADER_BYTES);
  for (let i = 0; i < length; i++) {
    let sum = 0; // averaged, because dropping samples would whistle
    for (let j = 0; j < step; j++) sum += sound[i * step + j];
    samples[i] = Math.max(-1, Math.min(1, sum / step)) * 32767;
  }
  return frame;
};

export const isVoiceFrame = (frame: ArrayBuffer) =>
  frame.byteLength > HEADER_BYTES && new DataView(frame).getFloat64(0, true) <= 0;

export const decodeVoiceFrame = (frame: ArrayBuffer) => {
  if (!isVoiceFrame(frame) || frame.byteLength % 2 !== 0) return null;
  const samples = Float32Array.from(new Int16Array(frame, HEADER_BYTES), (sample) => sample / 32767);
  const header = new DataView(frame);
  return { voiceId: -header.getFloat64(0, true), sampleRate: header.getUint32(8, true), samples };
};

const VOICE_PEAK = 0.015;
const HANG_PIECES = 14; // about 600 ms, so the ends of words and short breaths stay

/** Gives the pieces worth sending: nothing while it's quiet, and the piece before a voice starts, so words aren't cut. */
export const createVoiceGate = () => {
  let open = 0;
  let previous: Float32Array | null = null;
  return (sound: Float32Array): Float32Array[] => {
    const wasOpen = open > 0;
    open = sound.some((sample) => Math.abs(sample) > VOICE_PEAK) ? HANG_PIECES : open - 1;
    const before = previous;
    previous = sound;
    if (open <= 0) return [];
    return wasOpen || !before ? [sound] : [before, sound];
  };
};

/** Loudness from 0 (silent) to 5, about 9 dB per step. */
export const loudness = (samples: Float32Array) => {
  let peak = 0;
  for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
  if (peak < 0.0005) return 0;
  return Math.max(1, Math.min(5, Math.round(5 + (20 * Math.log10(peak)) / 9)));
};

export interface Schedule {
  start: number;
  end: number;
  rate: number;
  drift: number;
}

const JUMP_SECONDS = 0.1;

/**
 * When to play the next frame. Frames run back to back, because placing each one at its own
 * estimated time would leave tiny gaps that click. Small drift from the shared clock is closed
 * by playing up to 0.5% faster or slower; a big one means a stall, so jump.
 */
export const scheduleFrame = (
  previous: Schedule | null,
  target: number,
  now: number,
  duration: number
): Schedule | null => {
  const gap = previous ? previous.end - target : 0;
  if (!previous || previous.end < now || Math.abs(gap) > JUMP_SECONDS) {
    return target < now ? null : { start: target, end: target + duration, rate: 1, drift: 0 };
  }
  // Averaged, because each clock reading is a few milliseconds off
  const drift = previous.drift * 0.9 + gap * 0.1;
  const rate = Math.abs(drift) < 0.002 ? 1 : 1 + Math.max(-0.005, Math.min(0.005, drift * 0.3));
  return { start: previous.end, end: previous.end + duration / rate, rate, drift };
};
