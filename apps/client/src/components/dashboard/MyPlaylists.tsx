"use client";
import { getMyPlaylists } from "@/lib/googleSignIn";
import { cn } from "@/lib/utils";
import { useGlobalStore } from "@/store/global";
import { useGoogleSignIn } from "@/store/google";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum } from "@beatsync/shared";
import { useQuery } from "@tanstack/react-query";
import { Heart, ListVideo, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { Skeleton } from "../ui/skeleton";

interface MyPlaylistsProps {
  /** A wide button that signs in first if needed. Otherwise there is nothing here until someone signs in. */
  isInGuide?: boolean;
  onAdded?: () => void;
}

/** For admins, since it shows their own YouTube account. */
export const MyPlaylists = ({ isInGuide, onAdded }: MyPlaylistsProps) => {
  const [open, setOpen] = useState(false);
  const { account, login } = useGoogleSignIn();
  const socket = useGlobalStore((state) => state.socket);
  const playlists = useQuery({
    queryKey: ["my-playlists", account?.accessToken],
    queryFn: () => getMyPlaylists(account!),
    enabled: open && !!account,
    retry: 1,
  });

  if (!account && !isInGuide) return null;

  const handleOpenChange = (next: boolean) => {
    if (!next || account) return setOpen(next);
    login.mutate(undefined, {
      onSuccess: (signedIn) => setOpen(!!signedIn),
      onError: (error) => toast.error(error.message),
    });
  };

  const handleAdd = (playlistId: string, title: string) => {
    if (!socket || !account) return;
    sendWSRequest({
      ws: socket,
      request: { type: ClientActionEnum.enum.ADD_YOUTUBE_PLAYLIST, playlistId, accessToken: account.accessToken },
    });
    toast.info(`Adding songs from ${title}`);
    setOpen(false);
    onAdded?.();
  };

  return (
    <Dialog open={open && !!account} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="secondary"
          disabled={login.isPending}
          className={cn("cursor-pointer", isInGuide && "h-10 w-full")}
        >
          <ListVideo aria-hidden />
          {isInGuide ? (
            <span>{login.isPending ? "Waiting for Google..." : "Import YouTube playlist"}</span>
          ) : (
            <span>
              My <span className="max-sm:sr-only">YouTube </span>playlists
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto border border-neutral-800 bg-neutral-900">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">My YouTube playlists</DialogTitle>
          <DialogDescription className="text-left text-neutral-400">
            Choose a playlist to add its songs to the queue, up to 200.
          </DialogDescription>
        </DialogHeader>

        {playlists.isPending && (
          <div role="status" className="space-y-3 px-2 py-1.5">
            <span className="sr-only">Loading your playlists...</span>
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-center gap-3">
                <Skeleton className="h-12 w-20 shrink-0" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            ))}
          </div>
        )}
        {playlists.isError && (
          <div className="flex items-center justify-between gap-3">
            <p role="alert" className="text-sm text-red-300">
              {playlists.error.message}
            </p>
            <Button size="sm" variant="secondary" onClick={() => void playlists.refetch()}>
              Try again
            </Button>
          </div>
        )}
        <ul className="-mx-2 max-h-[50dvh] overflow-y-auto">
          {playlists.data?.map(({ id, title, songs, cover }) => (
            <li key={id}>
              <button
                type="button"
                disabled={songs === 0}
                onClick={() => handleAdd(id, title)}
                className="group flex w-full cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-neutral-800 focus-visible:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-400 disabled:pointer-events-none disabled:opacity-50"
              >
                <span className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded bg-neutral-700 text-neutral-300">
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element -- small external thumbnail, nothing to optimize
                    <img src={cover} alt="" loading="lazy" className="size-full object-cover" />
                  ) : id === "LL" ? (
                    <Heart className="size-4" aria-hidden />
                  ) : (
                    <ListVideo className="size-4" aria-hidden />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-white">{title}</span>
                  {songs !== undefined && (
                    <span className="block text-xs text-neutral-400">
                      {songs === 0 ? "Empty" : `${songs} ${songs === 1 ? "video" : "videos"}`}
                    </span>
                  )}
                </span>
                <Plus className="mr-1 size-4 shrink-0 text-neutral-400 group-hover:text-white" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
};
