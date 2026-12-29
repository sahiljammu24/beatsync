import { epochNow } from "@beatsync/shared";
import type { SendChatMessageSchema } from "@beatsync/shared/types/WSRequest";
import type { ServerWebSocket } from "bun";
import type { z } from "zod";
import { IS_DEMO_MODE } from "@/demo";
import { sendBroadcast, sendUnicast } from "@/utils/responses";
import type { BunServer, WSData } from "@/utils/websocket";
import { requireRoom } from "@/websocket/middlewares";

const REPEAT_AFTER_MS = 60_000;

export function handleSendChatMessage({
  ws,
  message,
  server,
}: {
  ws: ServerWebSocket<WSData>;
  message: z.infer<typeof SendChatMessageSchema>;
  server: BunServer;
}) {
  if (IS_DEMO_MODE) return;
  const { room } = requireRoom(ws);
  const { clientId } = ws.data;
  const { songUrl } = message;

  if (songUrl) {
    const notify = (ok: boolean, text: string) =>
      sendUnicast({ ws, message: { type: "YOUTUBE_NOTICE", ok, message: text } });
    if (!room.getAudioSources().some((source) => source.url === songUrl)) {
      return notify(false, "This song is no longer in the queue.");
    }
    const justAsked = room
      .getFullChatHistory()
      .some((m) => m.clientId === clientId && m.songUrl === songUrl && epochNow() - m.timestamp < REPEAT_AFTER_MS);
    if (justAsked) return notify(false, "You just asked for this song. Wait a minute to ask again.");
    notify(true, "Asked an admin in the chat to play it");
  }

  try {
    const chatMessage = room.addChatMessage({
      clientId,
      text: message.text,
      songUrl,
    });

    // Get the newest ID after adding the message
    const newestId = room.getNewestChatId();

    // Broadcast to all clients in room
    sendBroadcast({
      server,
      roomId: ws.data.roomId,
      message: {
        type: "ROOM_EVENT",
        event: {
          type: "CHAT_UPDATE",
          messages: [chatMessage], // Single message for new chat
          isFullSync: false, // This is an incremental update
          newestId, // Latest message ID
        },
      },
    });
  } catch (error) {
    console.error(`Failed to send chat message in room ${ws.data.roomId}:`, error);
  }
}
