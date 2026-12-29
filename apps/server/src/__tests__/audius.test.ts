import { describe, expect, it } from "bun:test";
import { fromAudius } from "@/managers/MusicProviderManager";

const track = {
  track_id: 1,
  title: "Song",
  duration: 180,
  is_streamable: true,
  is_stream_gated: false,
  artwork: null,
  user: { name: "Artist" },
};

describe("fromAudius", () => {
  it("drops paid, unavailable and very long tracks", () => {
    const { tracks } = fromAudius({
      data: [
        track,
        { ...track, track_id: 2, is_stream_gated: true },
        { ...track, track_id: 3, is_streamable: false },
        { ...track, track_id: 4, duration: 7372 },
      ],
    }).data;

    expect(tracks.items.map((t) => t.id)).toEqual([1]);
    expect(tracks.items[0].performer.name).toBe("Artist");
    expect(tracks.total).toBe(1);
  });
});
