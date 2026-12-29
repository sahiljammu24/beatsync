import { extractFileNameFromUrl } from "@/lib/utils";
import { useGlobalStore } from "@/store/global";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum } from "@beatsync/shared";
import { toast } from "sonner";
import { create } from "zustand";

const UNDO_MS = 5000;

/** Songs hidden here while they can still be brought back. */
export const usePendingRemovals = create<{ urls: string[] }>(() => ({ urls: [] }));

const forget = (url: string) =>
  usePendingRemovals.setState((state) => ({ urls: state.urls.filter((pending) => pending !== url) }));

/** The server deletes the file for good, so it is only told once undo has run out. */
export const removeTrack = (url: string) => {
  if (usePendingRemovals.getState().urls.includes(url)) return;
  usePendingRemovals.setState((state) => ({ urls: [...state.urls, url] }));

  const timer = setTimeout(() => {
    toast.dismiss(url);
    const { socket } = useGlobalStore.getState();
    if (socket?.readyState === WebSocket.OPEN) {
      sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.DELETE_AUDIO_SOURCES, urls: [url] } });
    }
    // Stay hidden until the server's new list arrives; if the delete failed, the song comes back
    setTimeout(() => forget(url), 2000);
  }, UNDO_MS);

  toast(`Removed "${extractFileNameFromUrl(url)}"`, {
    id: url,
    duration: UNDO_MS,
    action: {
      label: "Undo",
      onClick: () => {
        clearTimeout(timer);
        forget(url);
      },
    },
  });
};
