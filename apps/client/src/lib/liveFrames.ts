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

const VOICE_RATE = 24000;
/** How many samples become one. */
export const voiceStep = (sampleRate: number) => Math.max(1, Math.round(sampleRate / VOICE_RATE));

/** A voice on the call: 0 instead of a play time, which the server swaps for the speaker's number below 0, then one channel at about 24 kHz, a quarter of the size of live sound. */
export const encodeVoiceFrame = (sampleRate: number, sound: Float32Array) => {
  const step = voiceStep(sampleRate);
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

const HANG_PIECES = 14; // about 600 ms, so the ends of words and short breaths stay

const peakOf = (sound: Float32Array) => sound.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);

/**
 * Gives the pieces worth sending: nothing while it's quiet, and the piece before a voice starts, so words aren't cut.
 * Phones differ a lot in how loud a voice comes in, so it has to stand out from the background noise.
 */
export const createVoiceGate = (minPeak: number) => {
  let open = 0;
  let noise = Infinity;
  let previous: Float32Array | null = null;
  return (sound: Float32Array): Float32Array[] => {
    const wasOpen = open > 0;
    const peak = peakOf(sound);
    noise = Math.max(minPeak / 3, Math.min(peak, noise * 1.003)); // falls at once, rises slowly
    open = peak > noise * 3 ? HANG_PIECES : open - 1;
    const before = previous;
    previous = sound;
    if (open <= 0) return [];
    return wasOpen || !before ? [sound] : [before, sound];
  };
};

const VOICE_LEVEL = 0.14;

/** Brings every voice to the same good loudness, up to the given number of times louder. */
export const createLeveler = (maxGain: number) => {
  let gain = 1;
  let voice = 0; // how loud the talking was lately
  return (sound: Float32Array) => {
    const level = Math.sqrt(sound.reduce((sum, sample) => sum + sample * sample, 0) / sound.length);
    const from = gain;
    voice = Math.max(level, voice * 0.995);
    // Not between words, or the background would swell up and the next word would shout
    if (level > voice * 0.3 && level * maxGain > VOICE_LEVEL / 6) {
      const target = Math.min(maxGain, VOICE_LEVEL / level);
      gain += (target - gain) * (target < gain ? 0.5 : 0.15);
    }
    gain = Math.min(gain, 0.95 / peakOf(sound));
    // Changed little by little, because a sudden step clicks
    return sound.map((sample, i) => sample * (from + ((gain - from) * i) / sound.length));
  };
};

/**
 * Converts pieces of one sound to another sample rate as if they were one long piece. Left to the browser,
 * each piece is converted on its own and every join crackles.
 */
export const createResampler = (fromRate: number, toRate: number) => {
  let position = 0;
  let last = 0;
  return (sound: Float32Array<ArrayBuffer>) => {
    const result: number[] = [];
    for (; position < sound.length - 1; position += fromRate / toRate) {
      const i = Math.floor(position);
      const before = i < 0 ? last : sound[i];
      result.push(before + (sound[i + 1] - before) * (position - i));
    }
    position -= sound.length;
    last = sound[sound.length - 1];
    return Float32Array.from(result);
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
