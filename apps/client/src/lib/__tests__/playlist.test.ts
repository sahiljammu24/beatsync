import { describe, expect, it } from "bun:test";
import { parsePlaylist } from "../playlist";

describe("parsePlaylist", () => {
  it("reads an exported CSV with quoted commas, quotes and line breaks", () => {
    const csv =
      '\uFEFF"Track URI","Track Name","Album Name","Artist Name(s)"\r\n"spotify:track:1","Hello, ""World""","A\nB","One, Two"\r\n"spotify:track:2","Plain","","Solo"\r\n';
    expect(parsePlaylist(csv)).toEqual([
      { title: 'Hello, "World"', artist: "One" },
      { title: "Plain", artist: "Solo" },
    ]);
  });

  it("reads pasted lines and skips links", () => {
    expect(parsePlaylist("Jay-Z - Song - Live\n\nJust a title\nhttps://open.spotify.com/track/1")).toEqual([
      { artist: "Jay-Z", title: "Song - Live" },
      { artist: "", title: "Just a title" },
    ]);
  });
});
