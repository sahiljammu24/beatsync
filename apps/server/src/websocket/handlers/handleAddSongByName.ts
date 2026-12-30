import { IS_DEMO_MODE } from "@/demo";
import { searchYouTube } from "@/lib/youtubeSearch";
import { sendUnicast } from "@/utils/responses";
import { requireRoom } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";
import type { ExtractWSRequestFrom } from "@beatsync/shared";
import { handleAddYouTubeSong } from "./handleAddYouTubeSong";

/** Suggestions only have a name. YouTube is asked once someone picks one, since every search uses up the daily limit. */
export const handleAddSongByName: HandlerFunction<ExtractWSRequestFrom["ADD_SONG_BY_NAME"]> = async ({
  ws,
  message: { name, accessToken },
  server,
}) => {
  if (IS_DEMO_MODE) return;
  requireRoom(ws); // open to everyone: people who can't add songs ask for it in the chat
  const { songs, error } = await searchYouTube(name, accessToken);
  if (songs.length === 0) {
    sendUnicast({
      ws,
      message: { type: "YOUTUBE_NOTICE", ok: false, message: error ?? "YouTube can't find this song." },
    });
    return;
  }
  await handleAddYouTubeSong({ ws, message: { type: "ADD_YOUTUBE_SONG", videoId: songs[0].videoId }, server });
};
