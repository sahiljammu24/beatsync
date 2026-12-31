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

const TextSchema = z
  .object({ runs: z.array(z.object({ text: z.string() })) })
  .transform(({ runs }) => runs.map((run) => run.text).join(""));
const PageSchema = z.object({
  contents: z.object({
    twoColumnSearchResultsRenderer: z.object({
      primaryContents: z.object({
        sectionListRenderer: z.object({
          contents: z.array(z.object({ itemSectionRenderer: z.object({ contents: z.array(z.unknown()) }).optional() })),
        }),
      }),
    }),
  }),
});
const PageVideoSchema = z.object({
  videoRenderer: z.object({
    videoId: z.string().regex(/^[\w-]{11}$/),
    title: TextSchema,
    ownerText: TextSchema,
    lengthText: z.object({ simpleText: z.string() }), // live streams have none, and can't be played in sync
  }),
});

type Songs = YouTubeResultsType["songs"];
const cache = new Map<string, { answer: Promise<unknown>; at: number }>();

/** Everyone shares one small daily limit, so the same question is only paid for once, even if a whole room asks together. */
export const remember = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.answer as Promise<T>;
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

const explain = (status: number, body: string, isSignedIn = false) => {
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(body) || status === 429) {
    return "Today's YouTube limit is used up. You can still paste a link to a song.";
  }
  if (status === 400 || status === 401 || status === 403) {
    return isSignedIn
      ? "YouTube didn't accept your Google sign-in. Sign out of Google, then sign in again."
      : "YouTube search isn't working right now. You can still paste a link to a song.";
  }
  return "Couldn't reach YouTube. Try again.";
};

/** Its message is written for the person who asked. */
class YouTubeError extends Error {}
class PlaylistError extends YouTubeError {}

/**
 * Uses the server's key, or someone's own sign-in to reach their private playlists.
 * shortcut: anyone can use up the daily limit, add a limit per person if that happens
 */
const callYouTube = async (path: string, params: Record<string, string>, accessToken?: string): Promise<unknown> => {
  const key = process.env.YOUTUBE_API_KEY;
  if (!accessToken && !key) {
    throw new YouTubeError("This needs a Google sign-in. You can still paste a link to a song.");
  }
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : { "X-Goog-Api-Key": key! },
    signal: AbortSignal.timeout(8000),
  });
  if (response.ok) return response.json();
  const body = await response.text();
  console.error(`YouTube ${path} answered ${response.status}: ${body.slice(0, 300)}`);
  if (path === "playlistItems" && (response.status === 404 || body.includes("playlistItemsNotAccessible"))) {
    throw new PlaylistError("YouTube can't open this playlist. Make sure it isn't private.");
  }
  if (accessToken && response.status === 401) {
    throw new YouTubeError("Your Google sign-in has run out. Sign out of Google, then sign in again.");
  }
  throw new YouTubeError(explain(response.status, body, !!accessToken));
};

const toMessage = (error: unknown) => {
  if (error instanceof YouTubeError) return error.message;
  console.error("YouTube request failed:", error);
  return explain(0, "");
};

/** YouTube Music's own uploads carry the artist only in the channel name. */
export const nameSong = (title: string, channel: string) =>
  channel.endsWith(" - Topic") ? `${channel.slice(0, -" - Topic".length)} - ${title}` : title;

const searchWithKey = async (q: string): Promise<Songs> => {
  const found = await callYouTube("search", {
    part: "snippet",
    type: "video",
    videoCategoryId: MUSIC,
    videoEmbeddable: "true",
    videoSyndicated: "true",
    maxResults: "10",
    q,
  });
  return ResponseSchema.parse(found).items.map(({ id, snippet }) => ({
    videoId: id.videoId,
    title: decode(snippet.title),
    channel: decode(snippet.channelTitle),
    thumbnail: snippet.thumbnails.default?.url ?? "",
  }));
};

/**
 * Reads YouTube's own results page, which takes no key or sign-in and has no daily limit.
 * shortcut: YouTube doesn't support this and can change or block it, use only searchWithKey if that happens
 */
const searchPage = async (q: string): Promise<Songs> => {
  const response = await fetch(
    `https://www.youtube.com/results?${new URLSearchParams({ hl: "en", search_query: q })}`,
    {
      signal: AbortSignal.timeout(8000),
    }
  );
  if (!response.ok) throw new Error(`YouTube's results page answered ${response.status}`);
  const data = /var ytInitialData = (\{.*?\});<\/script>/.exec(await response.text())?.[1];
  if (!data) throw new Error("YouTube's results page has changed");
  return PageSchema.parse(JSON.parse(data))
    .contents.twoColumnSearchResultsRenderer.primaryContents.sectionListRenderer.contents.flatMap(
      (section) => section.itemSectionRenderer?.contents ?? []
    )
    .flatMap((item) => PageVideoSchema.safeParse(item).data?.videoRenderer ?? [])
    .slice(0, 10)
    .map(({ videoId, title, ownerText }) => ({
      videoId,
      title,
      channel: ownerText,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/default.jpg`,
    }));
};

export const searchYouTube = async (query: string): Promise<YouTubeResultsType> => {
  const q = query.trim().replace(/\s+/g, " ").slice(0, 200).toLowerCase();
  if (!q) return { songs: [] };

  try {
    const songs = await remember(`search ${q}`, () =>
      searchPage(q).catch((error: unknown) => {
        console.error("Searching without a key failed:", error);
        if (process.env.YOUTUBE_API_KEY) return searchWithKey(q);
        throw new YouTubeError("YouTube search isn't working right now. You can still paste a link to a song.");
      })
    );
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
export const readYouTubePlaylist = async (playlistId: string, accessToken?: string): Promise<PlaylistType> => {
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

const getSongs = async (params: Record<string, string>) =>
  SongVideosSchema.parse(
    await callYouTube("videos", { part: "snippet,contentDetails,status,statistics", ...params })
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

const getPopularSongs = async (region: string) =>
  (await getSongs({ chart: "mostPopular", videoCategoryId: MUSIC, regionCode: region, maxResults: String(PAGE) })).map(
    toResult
  );

/** The most played of the channel's latest uploads. Costs 3 units of the daily 10,000, where a search costs 100. */
const getChannelSongs = async (videoId: string) => {
  const [video] = ChannelSchema.parse(await callYouTube("videos", { part: "snippet", id: videoId })).items;
  if (!video) return [];
  const uploads = await callYouTube("playlistItems", {
    part: "contentDetails",
    maxResults: String(PAGE),
    playlistId: video.snippet.channelId.replace(/^UC/, "UU"), // every channel's uploads
  }).catch((error: unknown) => {
    if (error instanceof PlaylistError) return { items: [] }; // YouTube Music's own channels keep theirs closed
    throw error;
  });
  const ids = PlaylistPageSchema.parse(uploads).items.map((item) => item.contentDetails.videoId);
  if (ids.length === 0) return [];
  const songs = await getSongs({ id: ids.join(",") });
  return songs.sort((a, b) => b.statistics.viewCount - a.statistics.viewCount).map(toResult);
};

/** Songs from the same channel first, then what's popular in the country. Empty if YouTube can't be asked. */
export const suggestSongs = async (region: string, videoId?: string): Promise<Songs> => {
  const [channel, popular] = await Promise.allSettled([
    videoId && remember(`channel ${videoId}`, () => getChannelSongs(videoId)),
    remember(`popular ${region}`, () => getPopularSongs(region)),
  ]);
  const fromChannel =
    channel.status === "fulfilled" && channel.value
      ? channel.value.filter((song) => song.videoId !== videoId).slice(0, MAX_FROM_CHANNEL)
      : [];
  const songs = [...fromChannel, ...(popular.status === "fulfilled" ? popular.value : [])];
  return [...new Map(songs.map((song) => [song.videoId, song])).values()].filter((song) => song.videoId !== videoId);
};
