"use client";
import { matchSongs } from "@/lib/api";
import { parsePlaylist } from "@/lib/playlist";
import { useGlobalStore } from "@/store/global";
import { useRoomStore } from "@/store/room";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, MAX_IMPORT_SONGS, type SongType, type TrackType } from "@beatsync/shared";
import { useMutation } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";

const ADD_TIMEOUT_MS = 60_000;

/** Resolves when the server finishes one of the running song downloads. */
const nextJobDone = () =>
  new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const timer = setTimeout(finish, ADD_TIMEOUT_MS);
    const unsubscribe = useGlobalStore.subscribe((state, previous) => {
      if (state.activeStreamJobs < previous.activeStreamJobs) finish();
    });
  });

/**
 * One at a time, last song first, since each new song goes in front of the ones before it.
 * shortcut: a song change during a long import splits the list, add them in one request if that matters
 */
const addTracks = async (tracks: TrackType[]) => {
  const { roomId } = useRoomStore.getState();
  for (const track of [...tracks].reverse()) {
    const { socket } = useGlobalStore.getState();
    if (!socket || useRoomStore.getState().roomId !== roomId) return; // left the room
    const done = nextJobDone();
    sendWSRequest({
      ws: socket,
      request: {
        type: ClientActionEnum.enum.STREAM_MUSIC,
        trackId: track.id,
        trackName: `${track.performer.name} - ${track.title}`,
      },
    });
    await done;
  }
};

export const PlaylistImport = () => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const search = useMutation({
    mutationFn: matchSongs,
    onSuccess: ({ matches }, searched) => {
      // Uploads by someone else are usually remixes or covers, so leave them for the user to pick
      const byOthers = matches.flatMap((track, i) =>
        track && !track.performer.name.toLowerCase().includes(searched[i].artist.toLowerCase()) ? track.id : []
      );
      setSkipped(new Set(byOthers));
    },
  });

  const allSongs = parsePlaylist(text);
  const songs: SongType[] = allSongs.slice(0, MAX_IMPORT_SONGS);
  const found = search.data?.matches.flatMap((track) => track ?? []) ?? [];
  // Two playlist entries can match the same track
  const tracks = [...new Map(found.map((track) => [track.id, track])).values()];
  const chosen = tracks.filter((track) => !skipped.has(track.id));
  const missing = songs.filter((_, i) => !search.data?.matches[i]);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      search.reset();
      setSkipped(new Set());
    }
  };

  const toggle = (id: number) => {
    const next = new Set(skipped);
    if (!next.delete(id)) next.add(id);
    setSkipped(next);
  };

  const handleAdd = () => {
    toast.success(`Adding ${chosen.length} ${chosen.length === 1 ? "song" : "songs"} to the queue`);
    void addTracks(chosen);
    setText("");
    handleOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary" className="cursor-pointer">
          <FileText aria-hidden />
          <span>
            Import<span className="max-sm:sr-only"> playlist</span>
          </span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto border border-neutral-800 bg-neutral-900">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">Import a playlist</DialogTitle>
          <DialogDescription className="text-left text-neutral-400">
            {search.data
              ? `Found ${tracks.length} of ${songs.length} songs on Audius. Unticked ones are uploaded by someone else, often remixes.`
              : "PlayTogether looks for the same songs on Audius, a free music service. Many famous songs aren't there."}
          </DialogDescription>
        </DialogHeader>

        {search.data ? (
          <>
            {search.data.failed > 0 && (
              <p className="text-sm text-red-300">{search.data.failed} songs couldn&apos;t be checked. Try again.</p>
            )}
            <ul className="max-h-[40dvh] overflow-y-auto">
              {tracks.map((track) => (
                <li key={track.id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-neutral-800">
                    <input
                      type="checkbox"
                      checked={!skipped.has(track.id)}
                      onChange={() => toggle(track.id)}
                      className="size-4 shrink-0 accent-primary-400"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm text-white">{track.title}</span>
                      <span className="block truncate text-xs text-neutral-400">{track.performer.name}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {missing.length > 0 && (
              <details className="text-sm text-neutral-400">
                <summary className="cursor-pointer">{missing.length} not found</summary>
                <ul className="mt-2 max-h-32 overflow-y-auto pl-4 text-xs">
                  {missing.map((song, i) => (
                    <li key={i}>{song.artist ? `${song.artist} - ${song.title}` : song.title}</li>
                  ))}
                </ul>
              </details>
            )}
            <div className="flex gap-2">
              <Button variant="secondary" className="flex-1 cursor-pointer" onClick={() => search.reset()}>
                Back
              </Button>
              <Button className="flex-1 cursor-pointer" disabled={chosen.length === 0} onClick={handleAdd}>
                Add {chosen.length} {chosen.length === 1 ? "song" : "songs"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <label className="space-y-2 text-sm text-white">
              <span className="block">Song list, one per line</span>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={7}
                placeholder={"Artist - Title\nArtist - Title"}
                className="w-full rounded-lg border border-neutral-700 bg-neutral-800/50 p-3 text-base outline-none placeholder:text-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-400 sm:text-sm"
              />
            </label>
            <label className="space-y-2 text-sm text-white">
              <span className="block">Or open a playlist file (CSV or text)</span>
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setText(await file.text());
                }}
                className="w-full cursor-pointer text-sm text-neutral-400 file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-neutral-800 file:px-3 file:py-2 file:text-white"
              />
            </label>
            {text.trim() && songs.length === 0 && (
              <p className="text-sm text-red-300">
                No song names here. Spotify links can&apos;t be read, so paste the names or open an exported CSV.
              </p>
            )}
            {allSongs.length > MAX_IMPORT_SONGS && (
              <p className="text-sm text-red-300">
                Only the first {MAX_IMPORT_SONGS} of {allSongs.length} songs will be checked.
              </p>
            )}
            {search.isError && <p className="text-sm text-red-400">Couldn&apos;t search for these songs. Try again.</p>}
            <Button
              className="w-full cursor-pointer"
              disabled={songs.length === 0 || search.isPending}
              onClick={() => search.mutate(songs)}
            >
              {search.isPending
                ? "Looking for songs..."
                : songs.length === 1
                  ? "Find 1 song"
                  : `Find ${songs.length || ""} songs`}
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
