import type { ExtractWSRequestFrom } from "@beatsync/shared";
import { IS_DEMO_MODE } from "@/demo";
import { requireCanMutate } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";

export const handleSetSleepTimer: HandlerFunction<ExtractWSRequestFrom["SET_SLEEP_TIMER"]> = ({
  ws,
  message,
  server,
}) => {
  if (IS_DEMO_MODE) return;
  const { room } = requireCanMutate(ws);
  room.setSleepTimer(message.minutes, server);
};
