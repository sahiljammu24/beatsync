import { remember } from "@/lib/youtubeSearch";
import type { SuggestionsResponseType } from "@beatsync/shared";
import { z } from "zod";

const MIN_FANS = 1000; // Leaves out words of a title that happen to be some small artist's name
const MAX_LOOKUPS = 6;

const ArtistsSchema = z.object({
  data: z.array(z.object({ id: z.number(), name: z.string(), nb_fan: z.number() })),
});
const RadioSchema = z.object({
  data: z.array(
    z.object({
      title: z.string(),
      artist: z.object({ name: z.string() }),
      album: z.object({ cover_medium: z.string() }),
    })
  ),
});

const callDeezer = async (path: string): Promise<unknown> => {
  const response = await fetch(`https://api.deezer.com/${path}`, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error(`Deezer answered ${response.status}`);
  return response.json();
};

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();

const findArtist = async (name: string) => {
  const { data } = ArtistsSchema.parse(await callDeezer(`search/artist?limit=10&q=${encodeURIComponent(name)}`));
  return data
    .filter((artist) => plain(artist.name) === plain(name) && artist.nb_fan >= MIN_FANS)
    .sort((a, b) => b.nb_fan - a.nb_fan)[0];
};

/**
 * YouTube names songs "Artist - Title", but also "Title | Film | Singer".
 * shortcut: a film or label that shares an artist's name can win, use a music database that knows the song if that happens a lot
 */
const findArtistOf = async (name: string) => {
  const bare = name.replace(/\([^)]*\)|\[[^\]]*\]/g, " ");
  const [lead] = bare.split(/\s[-–—]\s|[|:]/);
  const artist = plain(lead) && (await findArtist(lead.trim()));
  if (artist) return artist;

  const parts = bare
    .split(/\s[-–—]\s|[|:,&/•]|\s(?:x|ft\.?|feat\.?|featuring|by)\s/i)
    .map((part) => part.trim())
    .filter((part) => plain(part).length > 1 && part !== lead.trim());
  const found = await Promise.all([...new Set(parts)].slice(0, MAX_LOOKUPS).map(findArtist));
  return found.filter((it) => !!it).sort((a, b) => b.nb_fan - a.nb_fan)[0];
};

/** Songs by the same and similar artists, from Deezer, which needs no account. Null if the artist isn't known there. */
export const findSimilarSongs = (name: string): Promise<SuggestionsResponseType | null> =>
  remember(`similar ${name.toLowerCase()}`, async () => {
    const artist = await findArtistOf(name);
    if (!artist) return null;
    const { data } = RadioSchema.parse(await callDeezer(`artist/${artist.id}/radio`));
    if (data.length === 0) return null;
    return {
      artist: artist.name,
      songs: data.map((song) => ({
        title: song.title,
        channel: song.artist.name,
        thumbnail: song.album.cover_medium,
      })),
    };
  });
