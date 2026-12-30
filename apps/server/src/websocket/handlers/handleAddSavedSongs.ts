import { IS_DEMO_MODE } from "@/demo";
import { sendBroadcast, sendUnicast } from "@/utils/responses";
import { requireCanMutate } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";
import { getYouTubeId, youTubeSongUrl, type AudioSourceType, type ExtractWSRequestFrom } from "@beatsync/shared";

type Songs = ExtractWSRequestFrom["ADD_SAVED_SONGS"]["songs"];
type Connection = Pick<Parameters<HandlerFunction<ExtractWSRequestFrom["ADD_SAVED_SONGS"]>>[0], "ws" | "server">;

export const countSongs = (songs: number) => `${songs} ${songs === 1 ? "song" : "songs"}`;

/** Adds the YouTube songs that aren't in the queue yet, and tells how many that were. */
export const queueYouTubeSongs = ({ ws, server, songs }: Connection & { songs: Songs }): number => {
  const { room } = requireCanMutate(ws);
  const queued = new Set(room.getAudioSources().map((source) => getYouTubeId(source.url)));
  const added: AudioSourceType[] = [];
  for (const { videoId, title } of songs) {
    if (queued.has(videoId)) continue;
    queued.add(videoId);
    added.push({ url: youTubeSongUrl(videoId, title) });
  }
  if (added.length === 0) return 0;

  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: { type: "ROOM_EVENT", event: { type: "SET_AUDIO_SOURCES", sources: room.addAudioSource(...added) } },
  });
  return added.length;
};

export const handleAddSavedSongs: HandlerFunction<ExtractWSRequestFrom["ADD_SAVED_SONGS"]> = ({
  ws,
  message: { songs },
  server,
}) => {
  if (IS_DEMO_MODE) return;
  const added = queueYouTubeSongs({ ws, server, songs });
  sendUnicast({
    ws,
    message: {
      type: "YOUTUBE_NOTICE",
      ok: added > 0,
      message: added > 0 ? `Added ${countSongs(added)}.` : "These songs are already in the queue.",
    },
  });
};
