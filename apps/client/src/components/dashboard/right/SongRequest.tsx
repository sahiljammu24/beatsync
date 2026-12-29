import { Button } from "@/components/ui/button";
import { useCanMutate, useGlobalStore } from "@/store/global";
import { sendWSRequest } from "@/utils/ws";
import { extractFileNameFromUrl } from "@/lib/utils";
import { Artwork } from "@/components/Artwork";
import { ClientActionEnum, getYouTubeId, type ChatMessageType } from "@beatsync/shared";
import { Check, Play, Plus } from "lucide-react";

/** A song someone asked for. Admins can add it to the queue and play it. */
export const SongRequest = ({ message: { videoId, songUrl, text } }: { message: ChatMessageType }) => {
  const canMutate = useCanMutate();
  const socket = useGlobalStore((state) => state.socket);
  const changeAudioSource = useGlobalStore((state) => state.changeAudioSource);
  const broadcastPlay = useGlobalStore((state) => state.broadcastPlay);
  const queued = useGlobalStore((state) =>
    state.audioSources.find(({ source }) => (songUrl ? source.url === songUrl : getYouTubeId(source.url) === videoId))
  );
  const isPlayingThis = useGlobalStore((state) => state.isPlaying && state.selectedAudioUrl === queued?.source.url);

  return (
    <div className="w-52 max-w-full py-1">
      <p className="text-xs opacity-80">{songUrl ? "Asks to play" : "Song request"}</p>
      <div className="mt-1.5 flex items-center gap-2">
        <Artwork url={songUrl ?? `https://www.youtube.com/watch?v=${videoId}`} />
        <p className="line-clamp-2 min-w-0 text-sm wrap-anywhere">{songUrl ? extractFileNameFromUrl(songUrl) : text}</p>
      </div>
      {isPlayingThis ? (
        <p className="mt-2 flex items-center gap-1 text-xs font-medium">
          <Play className="size-3.5 fill-current" /> Playing now
        </p>
      ) : queued && canMutate ? (
        <Button
          size="sm"
          disabled={!socket || queued.status === "loading" || queued.status === "error"}
          onClick={() => {
            changeAudioSource(queued.source.url);
            broadcastPlay(0);
          }}
          className="mt-2 w-full cursor-pointer rounded-full"
        >
          <Play className="fill-current" /> Play now
        </Button>
      ) : queued ? (
        <p className="mt-2 flex items-center gap-1 text-xs font-medium">
          <Check className="size-3.5" /> In the queue
        </p>
      ) : !videoId ? (
        <p className="mt-2 text-xs opacity-80">No longer in the queue</p>
      ) : canMutate ? (
        <Button
          size="sm"
          disabled={!socket}
          onClick={() =>
            socket && sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.ADD_YOUTUBE_SONG, videoId } })
          }
          className="mt-2 w-full cursor-pointer rounded-full"
        >
          <Plus /> Add to queue
        </Button>
      ) : (
        <p className="mt-2 text-xs opacity-80">Waiting for an admin</p>
      )}
    </div>
  );
};
