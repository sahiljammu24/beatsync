import { getLyricsQueries, pickLyrics, type LyricsEntry } from "@/lib/lyrics";
import { expect, it } from "bun:test";

const entry = (trackName: string, artistName: string, duration: number, line: string | null = trackName) =>
  ({
    trackName,
    artistName,
    duration,
    plainLyrics: "plain",
    syncedLyrics: line && `[00:01.50] ${line}\n[01:02.345] end`,
  }) satisfies LyricsEntry;

it("searches by the parts of a YouTube title that name the song", () => {
  expect(getLyricsQueries("Some Band - Blue Sky (Official Video)")).toEqual([
    "Some Band Blue Sky",
    "Some Band",
    "Blue Sky",
  ]);
  expect(getLyricsQueries("Blue Sky Full Video Song HD | Film | Singer")[1]).toBe("Blue Sky");
});

it("picks the same song in the length being played", () => {
  const entries = [
    entry("Blue Sky", "Some Band", 200, "album"),
    entry("Some Band - Blue Sky (Official Video)", "Some Band", 241, "video"),
    entry("Blue Sky", "Some Band", 240, null),
  ];
  const pick = (duration: number) => pickLyrics(entries, "Some Band - Blue Sky (Official Video)", duration);
  expect(pick(240)).toEqual({
    lines: [
      { time: 1.5, text: "video" },
      { time: 62.345, text: "end" },
    ],
  });
  expect(pick(199)).toMatchObject({ lines: [{ text: "album" }, {}] });
  expect(pickLyrics(entries.slice(2), "Some Band - Blue Sky", 240)).toEqual({ text: "plain" });
});

it("shows nothing rather than another song", () => {
  const others = [entry("Blue Sky", "Other Singer", 240), entry("Red Sky", "Some Band", 240)];
  expect(pickLyrics(others, "Some Band - Blue Sky", 240)).toBeNull();
});
