import { findSimilarSongs } from "@/lib/similarSongs";
import { afterEach, expect, it, mock, spyOn } from "bun:test";

afterEach(() => {
  mock.restore();
});

const ARTISTS = [
  { id: 1, name: "Justice", nb_fan: 800_000 },
  { id: 2, name: "Genesis", nb_fan: 1_200_000 },
  { id: 3, name: "Lover", nb_fan: 91 },
  { id: 4, name: "Diljit Dosanjh", nb_fan: 47_000 },
  { id: 5, name: "Simon & Garfunkel", nb_fan: 900_000 },
  { id: 6, name: "Simon", nb_fan: 2_000_000 },
  { id: 7, name: "Diljit Dosanjh Tribute", nb_fan: 3_000_000 },
];

it("finds a song's artist, wherever YouTube puts the name", async () => {
  spyOn(globalThis, "fetch").mockImplementation(((address: string) => {
    const { pathname, searchParams } = new URL(address);
    const q = searchParams.get("q")?.toLowerCase();
    if (q) return Promise.resolve(Response.json({ data: ARTISTS.filter((it) => it.name.toLowerCase().includes(q)) }));
    const [, , id] = pathname.split("/");
    const song = { title: `Radio ${id}`, artist: { name: "Someone similar" }, album: { cover_medium: "cover" } };
    return Promise.resolve(Response.json({ data: [song] }));
  }) as unknown as typeof fetch);

  const artistOf = async (name: string) => (await findSimilarSongs(name))?.artist;
  expect(await findSimilarSongs("Justice - Genesis (Official Video)")).toEqual({
    artist: "Justice", // not the band that shares the song's name
    songs: [{ title: "Radio 1", channel: "Someone similar", thumbnail: "cover" }],
  });
  expect(await artistOf("Lover - Diljit Dosanjh (Official Video)")).toBe("Diljit Dosanjh");
  expect(await artistOf("Naina | Crew | Diljit Dosanjh, Badshah")).toBe("Diljit Dosanjh");
  expect(await artistOf("Simon & Garfunkel - The Boxer")).toBe("Simon & Garfunkel");
  expect(await findSimilarSongs("Holiday video 2019")).toBeNull();
});
