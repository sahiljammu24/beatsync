import { useGlobalStore } from "@/store/global";
import { removeTrack, usePendingRemovals } from "@/store/removeTrack";
import { afterEach, beforeEach, expect, it, jest, mock } from "bun:test";
import { toast } from "sonner";

const URL_A = "http://files/room-1/a.mp3";
const URL_B = "http://files/room-1/b.mp3";
let sent: string[];

beforeEach(() => {
  jest.useFakeTimers();
  sent = [];
  useGlobalStore.setState({
    socket: { readyState: WebSocket.OPEN, send: mock((data: string) => sent.push(data)) } as unknown as WebSocket,
  });
});
afterEach(() => {
  jest.useRealTimers();
  useGlobalStore.setState({ socket: null });
});

it("deletes the file only after undo has run out", () => {
  removeTrack(URL_A);
  expect(usePendingRemovals.getState().urls).toEqual([URL_A]);
  jest.advanceTimersByTime(4900);
  expect(sent).toEqual([]);
  jest.advanceTimersByTime(200);
  expect(sent.map((data) => JSON.parse(data))).toEqual([{ type: "DELETE_AUDIO_SOURCES", urls: [URL_A] }]);
  jest.advanceTimersByTime(2000);
  expect(usePendingRemovals.getState().urls).toEqual([]);
});

it("never deletes after undo", () => {
  removeTrack(URL_B);
  const shown = toast.getHistory().find((item) => item.id === URL_B) as { action?: { onClick: (e: never) => void } };
  shown.action!.onClick({} as never);
  jest.advanceTimersByTime(20000);
  expect(sent).toEqual([]);
  expect(usePendingRemovals.getState().urls).toEqual([]);
});
