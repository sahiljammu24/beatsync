import type { YouTubeResultsType } from "@beatsync/shared";
import { z } from "zod";

const CACHE_MS = 24 * 60 * 60 * 1000;
const MAX_CACHED = 500;
const MUSIC = "10"; // YouTube's number for the music category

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

type Songs = YouTubeResultsType["songs"];
const cache = new Map<string, { answer: Promise<unknown>; at: number }>();

const recall = <T>(key: string) => {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.answer as Promise<T>;
};

/** Everyone's sign-ins share one small daily limit, so the same question is only paid for once, even if a whole room asks together. */
export const remember = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const cached = recall<T>(key);
  if (cached) return cached;
  const answer = load();
  cache.delete(key);
  cache.set(key, { answer, at: Date.now() });
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value!); // the oldest
  answer.catch(() => {
    if (cache.get(key)?.answer === answer) cache.delete(key); // so the next try asks again
  });
  return answer;
};

const ENTITIES: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&#39;": "'", "&lt;": "<", "&gt;": ">" };
const decode = (text: string) => text.replace(/&(?:amp|quot|#39|lt|gt);/g, (entity) => ENTITIES[entity]);

const explain = (status: number, body: string) => {
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(body) || status === 429) {
    return "Today's YouTube limit is used up. You can still paste a link to a song.";
  }
  if (status === 400 || status === 401 || status === 403) {
    return "YouTube didn't accept your Google sign-in. Sign out of Google, then sign in again.";
  }
  return "Couldn't reach YouTube. Try again.";
};

/** Its message is written for the person who asked. */
class YouTubeError extends Error {}
class PlaylistError extends YouTubeError {}

const callYouTube = async (path: string, params: Record<string, string>, accessToken: string): Promise<unknown> => {
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (response.ok) return response.json();
  const body = await response.text();
  console.error(`YouTube ${path} answered ${response.status}: ${body.slice(0, 300)}`);
  if (path === "playlistItems" && (response.status === 404 || body.includes("playlistItemsNotAccessible"))) {
    throw new PlaylistError("YouTube can't open this playlist. Make sure it isn't private.");
  }
  if (response.status === 401) {
    throw new YouTubeError("Your Google sign-in has run out. Sign out of Google, then sign in again.");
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

export const searchYouTube = async (query: string, accessToken: string): Promise<YouTubeResultsType> => {
  const q = query.trim().replace(/\s+/g, " ").slice(0, 200).toLowerCase();
  if (!q) return { songs: [] };

  try {
    const songs = await remember(`search ${q}`, async () => {
      const found = await callYouTube(
        "search",
        {
          part: "snippet",
          type: "video",
          videoCategoryId: MUSIC,
          videoEmbeddable: "true",
          videoSyndicated: "true",
          maxResults: "10",
          q,
        },
        accessToken
      );
      return ResponseSchema.parse(found).items.map(({ id, snippet }) => ({
        videoId: id.videoId,
        title: decode(snippet.title),
        channel: decode(snippet.channelTitle),
        thumbnail: snippet.thumbnails.default?.url ?? "",
      }));
    });
    return { songs };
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
export const readYouTubePlaylist = async (playlistId: string, accessToken: string): Promise<PlaylistType> => {
  const playlist: PlaylistType = { songs: [], unplayable: 0, hasMore: false };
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

const MIN_SONG_S = 120; // Leaves out Shorts and announcements
const MAX_SONG_S = 600; // Leaves out albums and hour-long mixes
const MAX_FROM_CHANNEL = 8;

const SongVideosSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({ title: z.string(), channelTitle: z.string(), categoryId: z.string() }),
      contentDetails: z.object({ duration: z.string() }),
      status: z.object({ embeddable: z.boolean(), privacyStatus: z.string() }),
      statistics: z.object({ viewCount: z.coerce.number().default(0) }),
    })
  ),
});
const ChannelSchema = z.object({ items: z.array(z.object({ snippet: z.object({ channelId: z.string() }) })) });

const toSeconds = (duration: string) => {
  const [, hours = 0, minutes = 0, seconds = 0] = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration) ?? [];
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
};

const getSongs = async (params: Record<string, string>, accessToken: string) =>
  SongVideosSchema.parse(
    await callYouTube("videos", { part: "snippet,contentDetails,status,statistics", ...params }, accessToken)
  ).items.filter(({ snippet, contentDetails, status }) => {
    const length = toSeconds(contentDetails.duration);
    return (
      snippet.categoryId === MUSIC &&
      status.embeddable &&
      status.privacyStatus === "public" && // the answer is shared, and a channel's owner is also shown private ones
      length >= MIN_SONG_S &&
      length <= MAX_SONG_S
    );
  });

const toResult = ({ id, snippet }: Awaited<ReturnType<typeof getSongs>>[number]) => ({
  videoId: id,
  title: snippet.title,
  channel: snippet.channelTitle.replace(/ - Topic$/, ""),
  thumbnail: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
});

const getPopularSongs = async (region: string, accessToken: string) =>
  (
    await getSongs(
      { chart: "mostPopular", videoCategoryId: MUSIC, regionCode: region, maxResults: String(PAGE) },
      accessToken
    )
  ).map(toResult);

/** The most played of the channel's latest uploads. Costs 3 units of the daily 10,000, where a search costs 100. */
const getChannelSongs = async (videoId: string, accessToken: string) => {
  const [video] = ChannelSchema.parse(await callYouTube("videos", { part: "snippet", id: videoId }, accessToken)).items;
  if (!video) return [];
  const uploads = await callYouTube(
    "playlistItems",
    {
      part: "contentDetails",
      maxResults: String(PAGE),
      playlistId: video.snippet.channelId.replace(/^UC/, "UU"), // every channel's uploads
    },
    accessToken
  ).catch((error: unknown) => {
    if (error instanceof PlaylistError) return { items: [] }; // YouTube Music's own channels keep theirs closed
    throw error;
  });
  const ids = PlaylistPageSchema.parse(uploads).items.map((item) => item.contentDetails.videoId);
  if (ids.length === 0) return [];
  const songs = await getSongs({ id: ids.join(",") }, accessToken);
  return songs.sort((a, b) => b.statistics.viewCount - a.statistics.viewCount).map(toResult);
};

/**
 * Songs from the same channel first, then what's popular in the country. Empty if YouTube can't be asked.
 * Someone who isn't signed in gets what others looked up in the last day.
 */
export const suggestSongs = async (region: string, accessToken?: string, videoId?: string): Promise<Songs> => {
  const ask = (key: string, load: (token: string) => Promise<Songs>) =>
    accessToken ? remember(key, () => load(accessToken)) : recall<Songs>(key);
  const [channel, popular] = await Promise.allSettled([
    videoId && ask(`channel ${videoId}`, (token) => getChannelSongs(videoId, token)),
    ask(`popular ${region}`, (token) => getPopularSongs(region, token)),
  ]);
  const fromChannel =
    channel.status === "fulfilled" && channel.value
      ? channel.value.filter((song) => song.videoId !== videoId).slice(0, MAX_FROM_CHANNEL)
      : [];
  const songs = [...fromChannel, ...(popular.status === "fulfilled" ? (popular.value ?? []) : [])];
  return [...new Map(songs.map((song) => [song.videoId, song])).values()].filter((song) => song.videoId !== videoId);
};
