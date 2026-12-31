import type { ExtractWSRequestFrom } from "@beatsync/shared/types/WSRequest";
import { IS_DEMO_MODE } from "@/demo";
import { sendBroadcast } from "@/utils/responses";
import { requireRoom } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

export const handleSetTalking: HandlerFunction<ExtractWSRequestFrom["SET_TALKING"]> = ({ ws, message, server }) => {
  if (IS_DEMO_MODE) return;
  const { room } = requireRoom(ws);
  room.setTalking(ws.data.clientId, message.active);
  // Sent even when refused, so the second person learns who is already talking
  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: { type: "ROOM_EVENT", event: { type: "TALKING", clientId: room.getTalkerId() } },
  });
};
