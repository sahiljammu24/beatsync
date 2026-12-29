import type { YouTubeResultsType } from "@beatsync/shared";
import { z } from "zod";

const CACHE_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED = 500;

const ResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.object({ videoId: z.string() }),
      snippet: z.object({
        title: z.string(),
        channelTitle: z.string(),
        thumbnails: z.object({ default: z.object({ url: z.string() }).optional() }),
      }),
    })
  ),
});

// A free key allows about 100 searches a day, so the same search is only paid for once
const cache = new Map<string, { results: YouTubeResultsType; at: number }>();

const ENTITIES: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">" };
const decode = (text: string) => text.replace(/&(?:amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity]);

const explain = (status: number, body: string) => {
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(body) || status === 429) {
    return "Today's YouTube limit is used up. You can still paste a link to a song.";
  }
  if (status === 400 || status === 401 || status === 403) {
    return "YouTube didn't accept the server's key. You can still paste a link to a song.";
  }
  return "Couldn't reach YouTube. Try again.";
};

/** Its message is written for the person who asked. */
class YouTubeError extends Error {}

const callYouTube = async (path: string, params: Record<string, string>, accessToken?: string): Promise<unknown> => {
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, {
    // Not in the address, so neither can end up in logs. Google refuses the two together if they are from different projects.
    headers: accessToken
      ? { Authorization: `Bearer ${accessToken}` }
      : { "X-Goog-Api-Key": process.env.YOUTUBE_API_KEY ?? "" },
    signal: AbortSignal.timeout(8000),
  });
  if (response.ok) return response.json();
  const body = await response.text();
  console.error(`YouTube ${path} answered ${response.status}: ${body.slice(0, 300)}`);
  if (path === "playlistItems" && (response.status === 404 || body.includes("playlistItemsNotAccessible"))) {
    throw new YouTubeError("YouTube can't open this playlist. Make sure it isn't private.");
  }
  if (accessToken && response.status === 401) {
    throw new YouTubeError("Your Google sign-in has run out. Sign out in My YouTube playlists, then sign in again.");
  }
  throw new YouTubeError(explain(response.status, body));
};

const toMessage = (error: unknown) => {
  if (error instanceof YouTubeError) return error.message;
  console.error("YouTube request failed:", error);
  return explain(0, "");
};

/** YouTube Music's own uploads carry the artist only in the channel name. */
export const nameSong = (title: string, channel: string) =>
  channel.endsWith(" - Topic") ? `${channel.slice(0, -" - Topic".length)} - ${title}` : title;

export const searchYouTube = async (query: string): Promise<YouTubeResultsType> => {
  const q = query.trim().replace(/\s+/g, " ").slice(0, 200).toLowerCase();
  if (!process.env.YOUTUBE_API_KEY)
    return { songs: [], error: "YouTube search isn't set up on the server yet. You can still paste a YouTube link." };
  if (!q) return { songs: [] };

  const cached = cache.get(q);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.results;

  try {
    const found = await callYouTube("search", {
      part: "snippet",
      type: "video",
      videoCategoryId: "10", // Music
      videoEmbeddable: "true",
      videoSyndicated: "true",
      maxResults: "10",
      q,
    });
    const results = {
      songs: ResponseSchema.parse(found).items.map(({ id, snippet }) => ({
        videoId: id.videoId,
        title: decode(snippet.title),
        channel: decode(snippet.channelTitle),
        thumbnail: snippet.thumbnails.default?.url ?? "",
      })),
    };
    cache.delete(q);
    cache.set(q, { results, at: Date.now() });
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!); // the oldest
    return results;
  } catch (error) {
    return { songs: [], error: toMessage(error) };
  }
};

const PAGE = 50; // YouTube's own limit per request
const MAX_PAGES = 4;

const PlaylistPageSchema = z.object({
  items: z.array(z.object({ contentDetails: z.object({ videoId: z.string() }) })),
  nextPageToken: z.string().optional(),
});
const VideosSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({ title: z.string(), channelTitle: z.string() }),
      status: z.object({ embeddable: z.boolean() }),
    })
  ),
});

interface PlaylistType {
  songs: { videoId: string; title: string }[];
  /** Private, deleted, or only allowed on YouTube itself. */
  unplayable: number;
  /** The playlist is longer than what was read. */
  hasMore: boolean;
  error?: string;
}

/** The playable songs of a playlist, in its order. Doesn't use up the daily searches. */
export const readYouTubePlaylist = async (playlistId: string, accessToken?: string): Promise<PlaylistType> => {
  const playlist: PlaylistType = { songs: [], unplayable: 0, hasMore: false };
  if (!accessToken && !process.env.YOUTUBE_API_KEY) {
    return {
      ...playlist,
      error: "Playlist links aren't set up on the server yet. You can still paste a link to a song.",
    };
  }
  try {
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const { items, nextPageToken } = PlaylistPageSchema.parse(
        await callYouTube(
          "playlistItems",
          {
            part: "contentDetails",
            maxResults: String(PAGE),
            playlistId,
            ...(pageToken && { pageToken }),
          },
          accessToken
        )
      );
      const ids = items.map((item) => item.contentDetails.videoId);
      if (ids.length > 0) {
        const videos = VideosSchema.parse(
          await callYouTube("videos", { part: "snippet,status", id: ids.join(",") }, accessToken)
        );
        const byId = new Map(videos.items.map((video) => [video.id, video]));
        for (const videoId of ids) {
          const video = byId.get(videoId);
          if (video?.status.embeddable) {
            playlist.songs.push({ videoId, title: nameSong(video.snippet.title, video.snippet.channelTitle) });
          } else playlist.unplayable++;
        }
      }
      pageToken = nextPageToken;
      if (!pageToken) break;
    }
    return { ...playlist, hasMore: !!pageToken };
  } catch (error) {
    return { songs: [], unplayable: 0, hasMore: false, error: toMessage(error) };
  }
};
