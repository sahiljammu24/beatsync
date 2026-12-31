import { describe, expect, it } from "bun:test";
import {
  createVoiceGate,
  decodeLiveFrame,
  decodeVoiceFrame,
  encodeLiveFrame,
  encodeVoiceFrame,
  loudness,
  scheduleFrame,
  type Schedule,
} from "../liveFrames";

describe("live frames", () => {
  it("survives a round trip and clips loud samples", () => {
    const frame = decodeLiveFrame(
      encodeLiveFrame(1234.5, 48000, new Float32Array([0.5, 2]), new Float32Array([-1, 0]))
    );
    expect(frame?.playAt).toBe(1234.5);
    expect(frame?.sampleRate).toBe(48000);
    expect(frame?.left[0]).toBeCloseTo(0.5, 3);
    expect(frame?.left[1]).toBe(1);
    expect(frame?.right[0]).toBe(-1);
    expect(decodeLiveFrame(new ArrayBuffer(13))).toBeNull();
  });
});

describe("voice frames", () => {
  it("sends nothing while it's quiet, and doesn't cut off the start of a word", () => {
    const gate = createVoiceGate();
    const [quiet, justBefore, word] = [0, 0.001, 0.2].map((level) => new Float32Array([level]));
    expect(gate(quiet)).toEqual([]);
    expect(gate(justBefore)).toEqual([]);
    expect(gate(word)).toEqual([justBefore, word]);
    expect(gate(quiet)).toEqual([quiet]); // a short breath
    for (let i = 0; i < 20; i++) gate(quiet);
    expect(gate(quiet)).toEqual([]);
  });

  it("shrinks to about 16 kHz, and is never taken for live sound", () => {
    const voice = encodeVoiceFrame(48000, new Float32Array([0.3, 0.6, 0.9, -1, -1, -1, 0.5]));
    const frame = decodeVoiceFrame(voice);
    expect(frame?.sampleRate).toBe(16000);
    expect(frame?.samples).toHaveLength(2);
    expect(frame?.samples[0]).toBeCloseTo(0.6, 3);
    expect(frame?.samples[1]).toBe(-1);
    expect(decodeVoiceFrame(encodeLiveFrame(1234.5, 48000, new Float32Array(2), new Float32Array(2)))).toBeNull();
  });
});

describe("loudness", () => {
  it("tells silence from very quiet sound", () => {
    expect(loudness(new Float32Array([0, 0]))).toBe(0);
    expect(loudness(new Float32Array([0, -0.002]))).toBe(1);
    expect(loudness(new Float32Array([-1, 0]))).toBe(5);
  });
});

describe("scheduleFrame", () => {
  it("plays frames back to back and closes a small drift", () => {
    let schedule: Schedule | null = scheduleFrame(null, 1.03, 0.5, 0.1);
    let ideal = 1; // the shared clock says 30ms earlier than we started
    for (let i = 0; i < 200; i++) {
      ideal += 0.1;
      const previousEnd = schedule!.end;
      schedule = scheduleFrame(schedule, ideal, ideal - 0.5, 0.1);
      expect(schedule!.start).toBe(previousEnd);
      expect(Math.abs(schedule!.rate - 1)).toBeLessThanOrEqual(0.005);
    }
    expect(Math.abs(schedule!.start - ideal)).toBeLessThan(0.005);
  });

  it("jumps after a stall and drops frames that are already late", () => {
    const old: Schedule = { start: 1, end: 1.1, rate: 1, drift: 0 };
    expect(scheduleFrame(old, 5, 4.5, 0.1)?.start).toBe(5);
    expect(scheduleFrame(old, 4, 4.5, 0.1)).toBeNull();
  });
});
