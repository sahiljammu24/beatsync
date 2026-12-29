import { IS_DEMO_MODE } from "@/demo";
import { readYouTubePlaylist } from "@/lib/youtubeSearch";
import { sendBroadcast, sendUnicast } from "@/utils/responses";
import { requireCanMutate, requireRoomAdmin } from "@/websocket/middlewares";
import type { HandlerFunction } from "@/websocket/types";
import { getYouTubeId, youTubeSongUrl, type ExtractWSRequestFrom } from "@beatsync/shared";

const count = (songs: number) => `${songs} ${songs === 1 ? "song" : "songs"}`;

export const handleAddYouTubePlaylist: HandlerFunction<ExtractWSRequestFrom["ADD_YOUTUBE_PLAYLIST"]> = async ({
  ws,
  message: { playlistId, accessToken },
  server,
}) => {
  if (IS_DEMO_MODE) return;
  const authorize = () => (accessToken ? requireRoomAdmin(ws) : requireCanMutate(ws));
  authorize();
  const notify = (ok: boolean, message: string) =>
    sendUnicast({ ws, message: { type: "YOUTUBE_NOTICE", ok, message } });

  const { songs, unplayable, hasMore, error } = await readYouTubePlaylist(playlistId, accessToken);
  if (error) return notify(false, error);
  const { room } = authorize(); // again, since rights can be taken away during the lookup

  // Checked after the lookup, so two people adding the same playlist at once still get one of each
  const queued = new Set(room.getAudioSources().map((source) => getYouTubeId(source.url)));
  let added = 0;
  for (const { videoId, title } of songs) {
    if (queued.has(videoId)) continue;
    queued.add(videoId);
    room.addAudioSource({ url: youTubeSongUrl(videoId, title) });
    added++;
  }
  if (added === 0) {
    return notify(
      false,
      songs.length > 0
        ? "These songs are already in the queue."
        : "This playlist is private, empty, or has no songs that can play here."
    );
  }

  sendBroadcast({
    server,
    roomId: ws.data.roomId,
    message: { type: "ROOM_EVENT", event: { type: "SET_AUDIO_SOURCES", sources: room.getAudioSources() } },
  });
  const notes = [
    `Added ${count(added)}.`,
    unplayable > 0 && `Left out ${count(unplayable)} that can't play outside YouTube.`,
    hasMore && `Only the first ${songs.length + unplayable} were read.`,
  ];
  notify(true, notes.filter(Boolean).join(" "));
};
