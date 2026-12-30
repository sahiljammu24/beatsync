import type { ExtractWSRequestFrom } from "@beatsync/shared";
import { IS_DEMO_MODE } from "@/demo";
import { sendBroadcast } from "@/utils/responses";
import { requireRoom } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

const MIN_GAP_MS = 150;

export const handleReact: HandlerFunction<ExtractWSRequestFrom["REACT"]> = ({ ws, message, server }) => {
  if (IS_DEMO_MODE) return;
  requireRoom(ws);
  const now = Date.now();
  if (now - (ws.data.lastReactionAt ?? 0) < MIN_GAP_MS) return; // so nobody can flood every screen
  ws.data.lastReactionAt = now;

  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: {
      type: "ROOM_EVENT",
      event: { type: "REACTION", emoji: message.emoji, clientId: ws.data.clientId },
    },
  });
};
