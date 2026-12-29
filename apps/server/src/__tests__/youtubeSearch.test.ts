import { readYouTubePlaylist, searchYouTube } from "@/lib/youtubeSearch";
import { afterEach, beforeEach, expect, it, mock, spyOn } from "bun:test";

const KEY = "test-key";
const originalKey = process.env.YOUTUBE_API_KEY;

beforeEach(() => {
  process.env.YOUTUBE_API_KEY = KEY;
});
afterEach(() => {
  if (originalKey === undefined) delete process.env.YOUTUBE_API_KEY;
  else process.env.YOUTUBE_API_KEY = originalKey;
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

it("reads results, and pays for the same search only once", async () => {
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
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(fetchSpy.mock.calls[0][0])).not.toContain(KEY);
});

it("explains a used-up limit, and tries again instead of remembering the failure", async () => {
  answer({ error: { errors: [{ reason: "quotaExceeded" }] } }, 403);
  expect((await searchYouTube("limited song")).error).toContain("used up");
  answer(FOUND);
  expect((await searchYouTube("limited song")).songs).toHaveLength(1);
});

it("says so when the server has no key", async () => {
  delete process.env.YOUTUBE_API_KEY;
  const fetchSpy = answer(FOUND);
  expect((await searchYouTube("anything")).error).toContain("set up");
  expect(fetchSpy).not.toHaveBeenCalled();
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

  const playlist = await readYouTubePlaylist("PL1");
  expect(playlist.songs.map((song) => song.title)).toEqual(["Artist - a", "Artist - b", "Artist - c"]);
  expect(playlist).toMatchObject({ unplayable: 2, hasMore: false });
});

it("opens a private playlist with the admin's sign-in instead of the server's key", async () => {
  delete process.env.YOUTUBE_API_KEY;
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
  expect((await readYouTubePlaylist("PLprivate")).error).toContain("private");
});
