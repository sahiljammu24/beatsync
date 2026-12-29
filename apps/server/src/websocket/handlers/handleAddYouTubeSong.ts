import { IS_DEMO_MODE } from "@/demo";
import { nameSong } from "@/lib/youtubeSearch";
import { sendBroadcast, sendUnicast } from "@/utils/responses";
import { getCanMutate } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";
import { getYouTubeId, youTubeSongUrl, type ExtractWSRequestFrom } from "@beatsync/shared";
import { z } from "zod";

const VideoInfoSchema = z.object({ title: z.string(), author_name: z.string() });

export const handleAddYouTubeSong: HandlerFunction<ExtractWSRequestFrom["ADD_YOUTUBE_SONG"]> = async ({
  ws,
  message: { videoId },
  server,
}) => {
  if (IS_DEMO_MODE) return;
  const fail = (error: string) => sendUnicast({ ws, message: { type: "YOUTUBE_NOTICE", ok: false, message: error } });

  let title: string;
  try {
    // Only names the song. Each device plays it in YouTube's own player
    const link = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
    const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${link}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 401 || response.status === 403) {
      return fail("The owner of this song only allows it on YouTube. Try another upload of it.");
    }
    if (response.status === 400 || response.status === 404) return fail("YouTube can't find this song.");
    if (!response.ok) throw new Error(`YouTube answered ${response.status}`);

    const info = VideoInfoSchema.parse(await response.json());
    title = nameSong(info.title, info.author_name);
  } catch (error) {
    console.error(`YouTube lookup failed for ${videoId}:`, error);
    return fail("Couldn't reach YouTube. Try again.");
  }

  // Both are checked after the lookup: rights can be taken away meanwhile, and two people can add the same song at once
  const { room, canMutate } = getCanMutate(ws);
  const isQueued = room.getAudioSources().some((source) => getYouTubeId(source.url) === videoId);
  if (isQueued) return fail("This song is already in the queue.");

  // Whoever can't change the queue asks for the song in the chat instead
  if (!canMutate) {
    const request = room.addChatMessage({ clientId: ws.data.clientId, text: title, videoId });
    sendBroadcast({
      server,
      roomId: ws.data.roomId,
      message: {
        type: "ROOM_EVENT",
        event: { type: "CHAT_UPDATE", messages: [request], isFullSync: false, newestId: request.id },
      },
    });
    sendUnicast({ ws, message: { type: "YOUTUBE_NOTICE", ok: true, message: "Asked for in the chat" } });
    return;
  }

  const sources = room.addAudioSource({ url: youTubeSongUrl(videoId, title) });
  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: { type: "ROOM_EVENT", event: { type: "SET_AUDIO_SOURCES", sources } },
  });
};
