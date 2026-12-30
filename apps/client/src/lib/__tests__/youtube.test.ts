import { extractFileNameFromUrl, findChangedSong, splitSongName } from "@/lib/utils";
import { catchUpRate } from "@/lib/youtube";
import { getYouTubeId, getYouTubePlaylistId, youTubeSongUrl } from "@beatsync/shared";
import { expect, it } from "bun:test";

const ID = "dQw4w9WgXcQ";

it("finds the song in every kind of YouTube link, and only there", () => {
  for (const link of [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://music.youtube.com/watch?v=${ID}&list=RDAMVM${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `  m.youtube.com/watch?app=desktop&v=${ID} `,
    `https://www.youtube.com/shorts/${ID}`,
  ]) {
    expect(getYouTubeId(link)).toBe(ID);
  }
  expect(getYouTubeId("https://music.youtube.com/playlist?list=PL123")).toBe("");
  expect(getYouTubeId(`https://youtube.com.evil.test/watch?v=${ID}`)).toBeNull();
  expect(getYouTubeId("http://localhost:9000/beatsync/room-1/a.mp3")).toBeNull();
  expect(getYouTubeId("daft punk one more time")).toBeNull();
});

it("reads playlist links, but treats a song opened from a playlist as that song", () => {
  expect(getYouTubePlaylistId("https://www.youtube.com/playlist?list=PL123-_a&si=x")).toBe("PL123-_a");
  expect(getYouTubePlaylistId("music.youtube.com/playlist?list=OLAK5uy_abc")).toBe("OLAK5uy_abc");
  expect(getYouTubePlaylistId(`https://www.youtube.com/watch?v=${ID}&list=PL123`)).toBeNull();
  expect(getYouTubePlaylistId("https://youtube.com.evil.test/playlist?list=PL123")).toBeNull();
});

it("keeps awkward titles intact inside the link", () => {
  const url = youTubeSongUrl(ID, "AC/DC - 100% #1? ☆");
  expect(getYouTubeId(url)).toBe(ID);
  expect(extractFileNameFromUrl(url)).toBe("AC/DC - 100% #1? ☆");
});

it("speeds up when behind, slows down when ahead, and settles", () => {
  expect(catchUpRate(0.03, false)).toBe(1.05);
  expect(catchUpRate(-0.1, false)).toBe(0.9);
  expect(catchUpRate(0.01, false)).toBe(1); // jitter while in time
  expect(catchUpRate(0.01, true)).toBe(1.05); // still closing the gap
  expect(catchUpRate(0.004, true)).toBe(1);
});

it("splits a song name into artist and title only when both are there", () => {
  expect(splitSongName("Daft Punk - Get Lucky - Live")).toEqual({ artist: "Daft Punk", title: "Get Lucky - Live" });
  expect(splitSongName("Jay-Z")).toEqual({ title: "Jay-Z" });
  expect(splitSongName(" - Intro")).toEqual({ title: " - Intro" });
});

it("finds the song that was added or moved, and ignores removals", () => {
  const queue = ["a", "b", "c", "d"];
  expect(findChangedSong(queue, ["a", "new", "b", "c", "d"])).toBe("new");
  expect(findChangedSong(queue, ["d", "a", "b", "c"])).toBe("d"); // moved up
  expect(findChangedSong(queue, ["b", "c", "a", "d"])).toBe("a"); // moved down
  expect(findChangedSong(queue, ["a", "c", "b", "d"])).toBe("c"); // neighbours
  expect(findChangedSong(queue, ["a", "c", "d"])).toBeUndefined();
  expect(findChangedSong(queue, [...queue])).toBeUndefined();
});
