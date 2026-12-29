import { audioContextManager } from "@/lib/audioContextManager";
import { useGlobalStore } from "@/store/global";
import { beforeAll, expect, it } from "bun:test";

beforeAll(() => {
  // happy-dom has no Web Audio
  const node = {} as never;
  Object.assign(audioContextManager, {
    getContext: () => node,
    getMasterGain: () => node,
    setMasterGain: () => {},
    setLowPassFreq: () => {},
    createBufferSource: () => node,
  });
});

// A second reset used to clear the player and skip setup if it landed just as the first setup finished
it("always leaves a ready player, however close together the resets are", async () => {
  const missing: number[] = [];
  for (let gap = 0; gap < 12; gap++) {
    useGlobalStore.getState().resetStore();
    for (let i = 0; i < gap; i++) await Promise.resolve();
    useGlobalStore.getState().resetStore();
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (!useGlobalStore.getState().audioPlayer) missing.push(gap);
  }
  expect(missing).toEqual([]);
});
