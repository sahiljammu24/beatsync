import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Whether this device takes part in voice calls. Off means it neither hears nor sends voices. */
export const useVoiceCallStore = create(persist(() => ({ isOn: true }), { name: "voice-call" }));
