import type { ExtractWSRequestFrom } from "@beatsync/shared";
import { IS_DEMO_MODE } from "@/demo";
import { sendBroadcast } from "@/utils/responses";
import { requireRoom } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

/** Open to everyone in the room: likes are how people without control have a say. */
export const handleLikeSong: HandlerFunction<ExtractWSRequestFrom["LIKE_SONG"]> = ({ ws, message, server }) => {
  if (IS_DEMO_MODE) return;
  const { room } = requireRoom(ws);
  if (!room.toggleLike(message.url, ws.data.clientId)) return;

  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: { type: "ROOM_EVENT", event: { type: "SET_AUDIO_SOURCES", sources: room.getAudioSources() } },
  });
};
