import type { ExtractWSRequestFrom } from "@beatsync/shared/types/WSRequest";
import { IS_DEMO_MODE } from "@/demo";
import { requireRoom } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

export const handleSetInCall: HandlerFunction<ExtractWSRequestFrom["SET_IN_CALL"]> = ({ ws, message, server }) => {
  if (IS_DEMO_MODE) return;
  const { room } = requireRoom(ws);
  room.setInCall(ws.data.clientId, message.active);
  room.broadcastCall(server); // even when the call is full, so the person who tried finds out
};
