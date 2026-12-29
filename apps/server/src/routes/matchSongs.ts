import { pickMatch } from "@/lib/matchSong";
import { MUSIC_PROVIDER_MANAGER } from "@/managers/MusicProviderManager";
import { errorResponse, jsonResponse } from "@/utils/responses";
import { MatchSongsSchema, type MatchSongsResponseType } from "@beatsync/shared";

const SEARCHES_AT_ONCE = 5;

export const handleMatchSongs = async (req: Request) => {
  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  const body: unknown = await req.json().catch(() => null);
  const parsed = MatchSongsSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse("Invalid song list", 400);
  }

  const { songs } = parsed.data;
  const result: MatchSongsResponseType = { matches: [], failed: 0 };

  for (let i = 0; i < songs.length; i += SEARCHES_AT_ONCE) {
    const batch = songs.slice(i, i + SEARCHES_AT_ONCE).map(async (song) => {
      try {
        const { data } = await MUSIC_PROVIDER_MANAGER.search(`${song.artist} ${song.title}`.trim());
        return pickMatch(song, data.tracks.items);
      } catch (error) {
        console.error("Playlist search failed:", error);
        result.failed++;
        return null;
      }
    });
    result.matches.push(...(await Promise.all(batch)));
  }

  if (result.failed === songs.length) {
    return errorResponse("Music search is not responding", 502);
  }
  return jsonResponse(result);
};
