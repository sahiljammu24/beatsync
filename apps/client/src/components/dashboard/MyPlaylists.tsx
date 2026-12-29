"use client";
import { getMyPlaylists, GOOGLE_CLIENT_ID, loadGoogle, signIn, signOut, type SignIn } from "@/lib/googleSignIn";
import { useGlobalStore } from "@/store/global";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum } from "@beatsync/shared";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";

/** For admins. The sign-in is only kept in this page's memory, so a refresh forgets it. */
export const MyPlaylists = () => {
  const [open, setOpen] = useState(false);
  const [account, setAccount] = useState<SignIn | null>(null);
  const socket = useGlobalStore((state) => state.socket);
  const google = useMutation({ mutationFn: loadGoogle });
  const playlists = useMutation({ mutationFn: getMyPlaylists });
  const login = useMutation({
    mutationFn: signIn,
    onSuccess: (signedIn) => {
      if (!signedIn) return;
      setAccount(signedIn);
      playlists.mutate(signedIn);
    },
  });

  if (!GOOGLE_CLIENT_ID) return null;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    if (!google.isSuccess) google.mutate();
    if (account && account.expiresAt < Date.now()) setAccount(null);
  };

  const handleAdd = (playlistId: string, title: string) => {
    if (!socket || !account) return;
    sendWSRequest({
      ws: socket,
      request: { type: ClientActionEnum.enum.ADD_YOUTUBE_PLAYLIST, playlistId, accessToken: account.accessToken },
    });
    toast.info(`Adding songs from ${title}`);
    setOpen(false);
  };

  const error = google.error ?? login.error;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="shrink-0 cursor-pointer rounded-sm text-neutral-300 underline-offset-4 outline-none hover:text-white hover:underline focus-visible:ring-2 focus-visible:ring-neutral-400"
        >
          My YouTube playlists
        </button>
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto border border-neutral-800 bg-neutral-900">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">My YouTube playlists</DialogTitle>
          <DialogDescription className="text-left text-neutral-400">
            {account
              ? "Choose a playlist to add its songs to the queue, up to 200."
              : "Sign in to add songs from your own playlists, private ones too. Beatsync can only view your YouTube account, and forgets your sign-in when you close or refresh this page."}
          </DialogDescription>
        </DialogHeader>

        {!account ? (
          <>
            {error && (
              <p role="alert" className="text-sm text-red-300">
                {error.message}
              </p>
            )}
            {google.isError ? (
              <Button className="w-full cursor-pointer" onClick={() => google.mutate()}>
                Try again
              </Button>
            ) : (
              <Button
                className="w-full cursor-pointer"
                disabled={!google.isSuccess || login.isPending}
                onClick={() => login.mutate()}
              >
                {login.isPending ? "Waiting for Google..." : "Sign in with Google"}
              </Button>
            )}
          </>
        ) : (
          <>
            {playlists.isPending && (
              <p role="status" className="text-sm text-neutral-300">
                Loading your playlists...
              </p>
            )}
            {playlists.isError && (
              <div className="flex items-center justify-between gap-3">
                <p role="alert" className="text-sm text-red-300">
                  {playlists.error.message}
                </p>
                <Button size="sm" variant="secondary" onClick={() => playlists.mutate(account)}>
                  Try again
                </Button>
              </div>
            )}
            <ul className="max-h-[50dvh] overflow-y-auto">
              {playlists.data?.map(({ id, title, songs }) => (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => handleAdd(id, title)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left text-sm outline-none hover:bg-neutral-800 focus-visible:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-400"
                  >
                    <span className="min-w-0 truncate text-white">{title}</span>
                    {songs !== undefined && (
                      <span className="shrink-0 text-xs text-neutral-400">
                        {songs} {songs === 1 ? "video" : "videos"}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
            <Button
              variant="secondary"
              className="w-full cursor-pointer"
              onClick={() => {
                signOut(account);
                setAccount(null);
                playlists.reset();
              }}
            >
              Sign out
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
