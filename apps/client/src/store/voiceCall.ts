import { create } from "zustand";
import { persist } from "zustand/middleware";

/** This device's own choices for voice calls. */
export const useVoiceCallStore = create(
  persist(
    () => ({
      isOn: true, // off means it neither hears nor sends voices
      volume: 1, // how loud the voices are, up to 2
      hasHeadphones: false, // no echo to remove, so the music can keep its full quality
    }),
    { name: "voice-call" }
  )
);
