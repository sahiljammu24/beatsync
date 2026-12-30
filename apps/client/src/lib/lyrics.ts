import { parseLrc, type LrcLine } from "@/lib/lrc";

export interface LyricsEntry {
  trackName: string;
  artistName: string;
  duration: number;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export type Lyrics = { lines: LrcLine[] } | { text: string };

const SAME_RECORDING_S = 3;
const BRACKETS = /\([^)]*\)|\[[^\]]*\]/g;
const NOISE = /\b(?:official|lyrics?|lyrical|full|music|video|audio|song|hd|4k)\b/gi;

const toWords = (text: string): string[] =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** YouTube names songs "Artist - Title (Official Video)", but also "Title | Film | Singer". */
export const getLyricsQueries = (name: string): string[] => {
  const parts = name
    .replace(BRACKETS, " ")
    .replace(NOISE, " ")
    .split(/\s[-–—]\s|[|:]/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter((part) => toWords(part).length > 0);
  return [...new Set([parts.slice(0, 2).join(" "), ...parts.slice(0, 2)])].filter(Boolean);
};

/** From LRCLIB, a free collection anyone can add to. No account needed. */
export const searchLyrics = async (name: string): Promise<LyricsEntry[]> => {
  const found = await Promise.allSettled(
    getLyricsQueries(name).map(async (query) => {
      const response = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`LRCLIB answered ${response.status}`);
      return (await response.json()) as LyricsEntry[];
    })
  );
  const [failed] = found.filter((it) => it.status === "rejected");
  if (failed && found.every((it) => it.status === "rejected")) throw failed.reason;
  return found.flatMap((it) => (it.status === "fulfilled" ? it.value : []));
};

/** The lyrics of this song, or null: someone else's song with a similar name is worse than none. */
export const pickLyrics = (entries: LyricsEntry[], name: string, duration: number): Lyrics | null => {
  const nameWords = new Set(toWords(name));
  const candidates = entries
    .flatMap((entry) => {
      const artist = toWords(entry.artistName);
      const track = toWords(entry.trackName.replace(BRACKETS, " "));
      const title = track.filter((word) => !artist.includes(word));
      const words = title.length > 0 ? title : track;
      const isSame =
        words.length > 0 &&
        words.every((word) => nameWords.has(word)) &&
        artist.some((word) => word.length > 2 && nameWords.has(word));
      const lines = isSame && entry.syncedLyrics ? parseLrc(entry.syncedLyrics) : [];
      if (!isSame || (lines.length === 0 && !entry.plainLyrics)) return [];
      return { lines, text: entry.plainLyrics ?? "", words: words.length, gap: Math.abs(entry.duration - duration) };
    })
    .sort(
      (a, b) =>
        Number(b.lines.length > 0) - Number(a.lines.length > 0) ||
        Number(b.gap <= SAME_RECORDING_S) - Number(a.gap <= SAME_RECORDING_S) ||
        b.words - a.words ||
        a.gap - b.gap
    );
  const best = candidates[0];
  if (!best) return null;
  return best.lines.length > 0 ? { lines: best.lines } : { text: best.text };
};
