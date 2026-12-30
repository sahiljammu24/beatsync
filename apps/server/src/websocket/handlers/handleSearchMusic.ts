import { IS_DEMO_MODE } from "@/demo";
import { searchYouTube } from "@/lib/youtubeSearch";
import { sendUnicast } from "@/utils/responses";
import { requireRoom } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";
import type { ExtractWSRequestFrom } from "@beatsync/shared";

export const handleSearchMusic: HandlerFunction<ExtractWSRequestFrom["SEARCH_MUSIC"]> = async ({ ws, message }) => {
  if (IS_DEMO_MODE) return;
  requireRoom(ws); // open to everyone: people who can't add songs search to ask for one
  sendUnicast({
    ws,
    message: { type: "SEARCH_RESPONSE", response: await searchYouTube(message.query, message.accessToken) },
  });
};
