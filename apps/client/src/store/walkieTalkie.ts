import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Whether this device uses the walkie-talkie. Off means it neither hears nor sends voices. */
export const useWalkieTalkieStore = create(persist(() => ({ isOn: true }), { name: "walkie-talkie" }));
