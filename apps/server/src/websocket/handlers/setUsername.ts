import type { ExtractWSRequestFrom } from "@beatsync/shared";
import { sendBroadcast } from "@/utils/responses";
import { requireRoom } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

export const handleSetUsername: HandlerFunction<ExtractWSRequestFrom["SET_USERNAME"]> = ({ ws, message, server }) => {
  const { room } = requireRoom(ws);
  // The connection decides whose name changes, so nobody can rename someone else
  room.setUsername(ws.data.clientId, message.username);
  ws.data.username = message.username;

  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: {
      type: "ROOM_EVENT",
      event: {
        type: "CLIENT_CHANGE",
        clients: room.getClients(),
      },
    },
  });
};
