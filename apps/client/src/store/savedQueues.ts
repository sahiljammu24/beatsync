import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface SavedQueue {
  name: string;
  songs: { videoId: string; title: string }[];
}

/** Kept in this browser only. Newest first. */
export const useSavedQueues = create<{ queues: SavedQueue[] }>()(
  persist(() => ({ queues: [] as SavedQueue[] }), { name: "saved-queues" })
);

/** Like "Friday evening party", with a number when that name is taken. */
export const suggestQueueName = (now: Date, taken: string[]) => {
  // Counting from 5 in the morning, so 1 am on Saturday is still Friday night
  const shifted = new Date(now.getTime() - 5 * 60 * 60 * 1000);
  const day = shifted.toLocaleDateString("en", { weekday: "long" });
  const hour = shifted.getHours();
  const part = hour < 7 ? "morning mix" : hour < 12 ? "afternoon mix" : hour < 16 ? "evening party" : "night party";
  const name = `${day} ${part}`;
  let suggestion = name;
  for (let n = 2; taken.includes(suggestion); n++) suggestion = `${name} ${n}`;
  return suggestion;
};

/** A queue with the same name is replaced. */
export const saveQueue = (queue: SavedQueue) =>
  useSavedQueues.setState((state) => ({ queues: [queue, ...state.queues.filter((it) => it.name !== queue.name)] }));

/** Hands back a way to undo it. */
export const deleteQueue = (name: string) => {
  const { queues } = useSavedQueues.getState();
  const deleted = queues.find((it) => it.name === name);
  useSavedQueues.setState({ queues: queues.filter((it) => it !== deleted) });
  return () => deleted && saveQueue(deleted);
};
