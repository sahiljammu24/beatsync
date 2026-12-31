import { readYouTubePlaylist, searchYouTube, suggestSongs } from "@/lib/youtubeSearch";
import { afterEach, beforeEach, expect, it, mock, spyOn } from "bun:test";

const TOKEN = "signed-in";
const KEY = "server-key";

const ownKey = process.env.YOUTUBE_API_KEY;
beforeEach(() => {
  process.env.YOUTUBE_API_KEY = KEY;
});
afterEach(() => {
  if (ownKey === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = ownKey;
  mock.restore();
});

const answer = (body: object, status = 200) =>
  spyOn(globalThis, "fetch").mockImplementation((() =>
    Promise.resolve(Response.json(body, { status }))) as unknown as typeof fetch);

const FOUND = {
  items: [
    {
      id: { videoId: "dQw4w9WgXcQ" },
      snippet: {
        title: "Rock &amp; Roll &#39;n&#39; &quot;Soul&quot;",
        channelTitle: "A &amp; B",
        thumbnails: { default: { url: "https://i.ytimg.com/a.jpg" } },
      },
    },
  ],
};

it("falls back to the key when the results page can't be read, and pays for the same search only once", async () => {
  const fetchSpy = answer(FOUND);
  const results = await searchYouTube("Rock and Roll");
  expect(results.songs).toEqual([
    {
      videoId: "dQw4w9WgXcQ",
      title: `Rock & Roll 'n' "Soul"`,
      channel: "A & B",
      thumbnail: "https://i.ytimg.com/a.jpg",
    },
  ]);
  expect(await searchYouTube("  rock  and roll ")).toEqual(results);
  expect(fetchSpy).toHaveBeenCalledTimes(2); // the page, then the key
  expect(JSON.stringify(fetchSpy.mock.calls.map(([address]) => address))).not.toContain(KEY);
});

it("searches without a key, leaving out live streams and anything that isn't a video", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const video = (videoId: string, extra: object) => ({
    videoRenderer: {
      videoId,
      title: { runs: [{ text: "Rock " }, { text: "& Roll" }] },
      ownerText: { runs: [{ text: "Artist" }] },
      ...extra,
    },
  });
  const items = [
    { adSlotRenderer: {} },
    video("livestream1", {}),
    video("dQw4w9WgXcQ", { lengthText: { simpleText: "3:33" } }),
  ];
  const contents = [{ itemSectionRenderer: { contents: items } }, { continuationItemRenderer: {} }];
  const data = {
    contents: { twoColumnSearchResultsRenderer: { primaryContents: { sectionListRenderer: { contents } } } },
  };
  const page = (html: string) =>
    spyOn(globalThis, "fetch").mockImplementation((() =>
      Promise.resolve(new Response(html))) as unknown as typeof fetch);

  page(`<script>var ytInitialData = ${JSON.stringify(data)};</script>`);
  expect(await searchYouTube("keyless")).toEqual({
    songs: [
      {
        videoId: "dQw4w9WgXcQ",
        title: "Rock & Roll",
        channel: "Artist",
        thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg",
      },
    ],
  });
  page("<p>changed</p>");
  expect((await searchYouTube("keyless changed")).error).toContain("still paste a link");
});

it("explains a used-up limit, and tries again instead of remembering the failure", async () => {
  answer({ error: { errors: [{ reason: "quotaExceeded" }] } }, 403);
  expect((await searchYouTube("limited song")).error).toContain("used up");
  answer(FOUND);
  expect((await searchYouTube("limited song")).songs).toHaveLength(1);
});

it("reads every page of a playlist in order, without songs that can't play here", async () => {
  const video = (id: string, embeddable = true) => ({
    id,
    snippet: { title: id, channelTitle: "Artist - Topic" },
    status: { embeddable },
  });
  const item = (videoId: string) => ({ contentDetails: { videoId } });
  spyOn(globalThis, "fetch").mockImplementation(((address: string) => {
    const { pathname, searchParams } = new URL(address);
    if (pathname.endsWith("/videos")) {
      // Answers out of order, and leaves out the deleted one
      const known = [video("c"), video("blocked", false), video("a"), video("b")];
      return Promise.resolve(Response.json({ items: known.filter((v) => searchParams.get("id")!.includes(v.id)) }));
    }
    return Promise.resolve(
      Response.json(
        searchParams.get("pageToken") === "2"
          ? { items: [item("c")] }
          : { items: [item("a"), item("deleted"), item("blocked"), item("b")], nextPageToken: "2" }
      )
    );
  }) as unknown as typeof fetch);

  const playlist = await readYouTubePlaylist("PL1", TOKEN);
  expect(playlist.songs.map((song) => song.title)).toEqual(["Artist - a", "Artist - b", "Artist - c"]);
  expect(playlist).toMatchObject({ unplayable: 2, hasMore: false });
});

it("reads private playlists with the person's own sign-in", async () => {
  const fetchSpy = answer({ items: [] });
  expect((await readYouTubePlaylist("LL", "signed-in")).error).toBeUndefined();
  const [address, options] = fetchSpy.mock.calls[0];
  expect(options?.headers).toEqual({ Authorization: "Bearer signed-in" });
  expect(JSON.stringify(address)).not.toContain("signed-in");

  answer({ error: {} }, 401);
  expect((await readYouTubePlaylist("LL", "old")).error).toContain("sign in again");
});

it("explains a playlist it can't open", async () => {
  answer({ error: { errors: [{ reason: "playlistNotFound" }] } }, 404);
  expect((await readYouTubePlaylist("PLprivate", TOKEN)).error).toContain("private");
});

it("suggests songs from the same channel, most played first, then popular ones", async () => {
  const video = (
    id: string,
    viewCount: string,
    duration = "PT3M",
    categoryId = "10",
    embeddable = true,
    privacyStatus = "public"
  ) => ({
    id,
    snippet: { title: id, channelTitle: "Artist", categoryId, channelId: "UCabc" },
    contentDetails: { duration },
    status: { embeddable, privacyStatus },
    statistics: { viewCount },
  });
  const uploads = [
    video("playing", "9"),
    video("known", "2"),
    video("hit", "5"),
    video("short", "8", "PT45S"),
    video("mix", "8", "PT1H2M"),
    video("vlog", "8", "PT3M", "24"),
    video("blocked", "8", "PT3M", "10", false),
    video("private", "8", "PT3M", "10", true, "private"),
    video("unlisted", "8", "PT3M", "10", true, "unlisted"),
  ];
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(((address: string) => {
    const { pathname, searchParams } = new URL(address);
    if (pathname.endsWith("/playlistItems")) {
      expect(searchParams.get("playlistId")).toBe("UUabc");
      return Promise.resolve(Response.json({ items: uploads.map((v) => ({ contentDetails: { videoId: v.id } })) }));
    }
    return Promise.resolve(
      Response.json({ items: searchParams.has("chart") ? [video("hit", "5"), video("chart", "1")] : uploads })
    );
  }) as unknown as typeof fetch);

  // A whole room asks at once when the song changes
  const [first] = await Promise.all([suggestSongs("IN", "playing"), suggestSongs("IN", "playing")]);
  expect(first.map((song) => song.videoId)).toEqual(["hit", "known", "chart"]);
  expect(fetchSpy).toHaveBeenCalledTimes(4);
});

it("still suggests popular songs when the channel keeps its uploads closed", async () => {
  spyOn(globalThis, "fetch").mockImplementation(((address: string) => {
    if (address.includes("/playlistItems")) return Promise.resolve(Response.json({}, { status: 404 }));
    const item = {
      id: "popular",
      snippet: { title: "Song", channelTitle: "Artist - Topic", categoryId: "10", channelId: "UCtopic" },
      contentDetails: { duration: "PT3M" },
      status: { embeddable: true, privacyStatus: "public" },
      statistics: {},
    };
    return Promise.resolve(Response.json({ items: [item] }));
  }) as unknown as typeof fetch);
  expect(await suggestSongs("GB", "topicSong")).toEqual([
    {
      videoId: "popular",
      title: "Song",
      channel: "Artist",
      thumbnail: "https://i.ytimg.com/vi/popular/mqdefault.jpg",
    },
  ]);
});
