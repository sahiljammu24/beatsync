import { describe, expect, it } from "bun:test";
import { fromAudius } from "@/managers/MusicProviderManager";
import { pickMatch } from "@/lib/matchSong";

const tracks = (...list: [title: string, artist: string][]) =>
  fromAudius({
    data: list.map(([title, name], i) => ({
      track_id: i,
      title,
      duration: 180,
      is_streamable: true,
      is_stream_gated: false,
      user: { name },
    })),
  }).data.tracks.items;

describe("pickMatch", () => {
  it("prefers the artist's own upload over remixes", () => {
    const list = tracks(["Strobe (Someone Remix)", "deadmau5"], ["deadmau5 - Strobe", "Fan"], ["Strobe", "deadmau5"]);
    expect(pickMatch({ artist: "deadmau5", title: "Strobe" }, list)?.id).toBe(2);
  });

  it("rejects the same title by another artist and partial words", () => {
    const list = tracks(["Hello", "Cover Band"], ["Hellos", "Adele"]);
    expect(pickMatch({ artist: "Adele", title: "Hello" }, list)).toBeNull();
  });

  it("ignores remaster and featuring notes, accents and script", () => {
    expect(pickMatch({ artist: "Beyoncé", title: "Halo - 2009 Remaster" }, tracks(["Halo", "Beyonce"]))).not.toBeNull();
    expect(pickMatch({ artist: "A", title: "Song (feat. B)" }, tracks(["Song", "A"]))).not.toBeNull();
    expect(pickMatch({ artist: "ਸਿੱਧੂ", title: "ਗੀਤ" }, tracks(["ਹੋਰ", "ਸਿੱਧੂ"]))).toBeNull();
  });
});
