import type { SongType, TrackType } from "@beatsync/shared";

/** Lowercase words only, keeping every script, without "(feat. X)" or "- 2011 Remaster" extras. */
const words = (text: string) => {
  const cleaned = text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[([](?:feat|ft|with|from)\b[^)\]]*[)\]]/g, " ")
    .replace(/[-([][^-([]*\bremaster(?:ed)?\b.*$/g, " ")
    .replace(/[\u0300-\u036f'’]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
  return ` ${cleaned} `;
};

/** Best result that really looks like the song, or null. Audius is full of covers, so the artist must match too. */
export const pickMatch = (song: SongType, tracks: TrackType[]): TrackType | null => {
  const title = words(song.title);
  const artist = words(song.artist);
  if (!title.trim()) return null;

  const candidates = tracks.filter((track) => {
    const trackTitle = words(track.title);
    if (!artist.trim()) return trackTitle === title;
    return trackTitle.includes(title) && (words(track.performer.name).includes(artist) || trackTitle.includes(artist));
  });

  // The artist's own upload with the exact title beats remixes and re-uploads
  const score = (track: TrackType) =>
    (words(track.title) === title ? 1 : 0) + (artist.trim() && words(track.performer.name) === artist ? 2 : 0);
  return candidates.sort((a, b) => score(b) - score(a))[0] ?? null;
};
