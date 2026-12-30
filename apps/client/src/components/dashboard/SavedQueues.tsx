"use client";
import { extractFileNameFromUrl } from "@/lib/utils";
import { useCanMutate, useGlobalStore } from "@/store/global";
import { deleteQueue, saveQueue, suggestQueueName, useSavedQueues, type SavedQueue } from "@/store/savedQueues";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, getYouTubeId, MAX_SAVED_SONGS } from "@beatsync/shared";
import { Bookmark, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Input } from "../ui/input";

const count = (songs: number) => `${songs} ${songs === 1 ? "song" : "songs"}`;

export const SavedQueues = () => {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const canMutate = useCanMutate();
  const socket = useGlobalStore((state) => state.socket);
  const audioSources = useGlobalStore((state) => state.audioSources);
  const queues = useSavedQueues((state) => state.queues);
  const trimmed = name.trim();

  const songs = audioSources
    .flatMap(({ source: { url } }) => {
      const videoId = getYouTubeId(url);
      return videoId ? { videoId, title: extractFileNameFromUrl(url) } : [];
    })
    .slice(0, MAX_SAVED_SONGS);
  const leftOut = audioSources.length - songs.length;

  const handleOpenChange = (isOpen: boolean) => {
    if (isOpen) {
      setName(
        suggestQueueName(
          new Date(),
          queues.map((queue) => queue.name)
        )
      );
    }
    setOpen(isOpen);
  };

  const handleSave = () => {
    if (!trimmed || songs.length === 0) return;
    saveQueue({ name: trimmed, songs });
    toast.success(`Saved ${count(songs.length)} as ${trimmed}`);
    setName("");
  };

  const handleAdd = (queue: SavedQueue) => {
    if (!socket) return;
    sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.ADD_SAVED_SONGS, songs: queue.songs } });
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary" className="cursor-pointer">
          <Bookmark aria-hidden />
          Saved
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto border border-neutral-800 bg-neutral-900">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Saved queues</DialogTitle>
          <DialogDescription className="text-left text-neutral-400">
            Kept in this browser, so you can add them again in any room.
          </DialogDescription>
        </DialogHeader>

        {songs.length > 0 && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleSave();
            }}
          >
            <label htmlFor="queue-name" className="text-sm text-white">
              Save the {count(songs.length)} in this queue as
            </label>
            <div className="mt-2 flex gap-2">
              <Input
                id="queue-name"
                autoComplete="off"
                maxLength={60}
                placeholder="Friday evening party"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="border-neutral-700 bg-neutral-800"
              />
              <Button type="submit" disabled={!trimmed} className="cursor-pointer">
                {queues.some((queue) => queue.name === trimmed) ? "Replace" : "Save"}
              </Button>
            </div>
            {leftOut > 0 && (
              <p className="mt-2 text-xs text-neutral-400">
                {count(leftOut)} left out. Only YouTube songs can be saved, up to {MAX_SAVED_SONGS}.
              </p>
            )}
          </form>
        )}

        {queues.length === 0 ? (
          <p className="text-sm text-neutral-400">
            {songs.length > 0
              ? "Nothing saved yet."
              : "Nothing saved yet. Add YouTube songs first, then save them here."}
          </p>
        ) : (
          <ul className="max-h-[40dvh] divide-y divide-neutral-800 overflow-y-auto">
            {queues.map((queue) => (
              <li key={queue.name} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-white">{queue.name}</p>
                  <p className="text-xs text-neutral-400">{count(queue.songs.length)}</p>
                </div>
                {canMutate && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Add ${queue.name} to the queue`}
                    className="cursor-pointer"
                    onClick={() => handleAdd(queue)}
                  >
                    Add
                  </Button>
                )}
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Delete ${queue.name}`}
                  title="Delete"
                  className="cursor-pointer text-neutral-400 hover:text-red-400"
                  onClick={() => {
                    const undo = deleteQueue(queue.name);
                    setOpen(false); // Undo can't be pressed behind this window
                    toast(`Deleted ${queue.name}`, { action: { label: "Undo", onClick: undo } });
                  }}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
};
