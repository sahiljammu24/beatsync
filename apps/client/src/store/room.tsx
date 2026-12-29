"use client";
import { create } from "zustand";

const USERNAME_KEY = "username";

// Interface for just the state values (without methods)
interface RoomStateValues {
  roomId: string;
  username: string | null; // null until the name saved on this device is read, "" if there is none
  isLoadingRoom: boolean;
}

interface RoomState extends RoomStateValues {
  setRoomId: (roomId: string) => void;
  setUsername: (username: string) => void;
  loadUsername: () => void;
  setIsLoading: (isLoading: boolean) => void;
  reset: () => void;
}

// Define initial state object
const initialState: RoomStateValues = {
  roomId: "",
  username: null,
  isLoadingRoom: false,
};

export const useRoomStore = create<RoomState>()((set) => ({
  // Set initial state
  ...initialState,

  // Actions
  setRoomId: (roomId) => set({ roomId }),
  setUsername: (username) => {
    localStorage.setItem(USERNAME_KEY, username);
    set({ username });
  },
  loadUsername: () => set({ username: localStorage.getItem(USERNAME_KEY) ?? "" }),
  setIsLoading: (isLoading) => set({ isLoadingRoom: isLoading }),

  // Reset to initial state
  reset: () =>
    set((state) => ({
      ...initialState,
      username: state.username, // Preserve the current username
    })),
}));
