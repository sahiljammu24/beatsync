import type { ExtractWSRequestFrom } from "@beatsync/shared/types/WSRequest";
import { sendBroadcast } from "@/utils/responses";
import { requireRoomAdmin } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

export const handleSetLiveAudio: HandlerFunction<ExtractWSRequestFrom["SET_LIVE_AUDIO"]> = ({
  ws,
  message,
  server,
}) => {
  const { room } = requireRoomAdmin(ws);
  room.setLiveAudio(ws.data.clientId, message.active);
  // Sent even when refused, so the second admin learns who is already sharing
  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: { type: "ROOM_EVENT", event: { type: "LIVE_AUDIO", clientId: room.getLiveStreamerId() } },
  });
};
