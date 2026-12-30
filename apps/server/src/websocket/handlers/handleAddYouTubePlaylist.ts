import { IS_DEMO_MODE } from "@/demo";
import { readYouTubePlaylist } from "@/lib/youtubeSearch";
import { sendUnicast } from "@/utils/responses";
import { countSongs, queueYouTubeSongs } from "@/websocket/handlers/handleAddSavedSongs";
import { requireCanMutate } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";
import type { ExtractWSRequestFrom } from "@beatsync/shared";

export const handleAddYouTubePlaylist: HandlerFunction<ExtractWSRequestFrom["ADD_YOUTUBE_PLAYLIST"]> = async ({
  ws,
  message: { playlistId, accessToken },
  server,
}) => {
  if (IS_DEMO_MODE) return;
  requireCanMutate(ws);
  const notify = (ok: boolean, message: string) =>
    sendUnicast({ ws, message: { type: "YOUTUBE_NOTICE", ok, message } });

  const { songs, unplayable, hasMore, error } = await readYouTubePlaylist(playlistId, accessToken);
  if (error) return notify(false, error);

  // Checks rights and duplicates again, since both can change during the lookup
  const added = queueYouTubeSongs({ ws, server, songs });
  if (added === 0) {
    return notify(
      false,
      songs.length > 0
        ? "These songs are already in the queue."
        : "This playlist is private, empty, or has no songs that can play here."
    );
  }

  const notes = [
    `Added ${countSongs(added)}.`,
    unplayable > 0 && `Left out ${countSongs(unplayable)} that can't play outside YouTube.`,
    hasMore && `Only the first ${songs.length + unplayable} were read.`,
  ];
  notify(true, notes.filter(Boolean).join(" "));
};
