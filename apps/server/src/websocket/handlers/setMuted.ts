import type { ExtractWSRequestFrom } from "@beatsync/shared/types/WSRequest";
import { requireRoomAdmin } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

export const handleSetMuted: HandlerFunction<ExtractWSRequestFrom["SET_MUTED"]> = ({ ws, message, server }) => {
  const { room } = requireRoomAdmin(ws);
  room.setMuted(message.clientId, message.isMuted);
  room.broadcastCall(server);
};
