import type { SongType } from "@beatsync/shared";

const parseCsv = (text: string): string[][] => {
  const rows: string[][] = [[]];
  // Each match is one cell (quoted or plain) and the separator after it
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\n]*))(,|\n|$)/g)) {
    rows[rows.length - 1].push((quoted?.replaceAll('""', '"') ?? plain ?? "").trim());
    if (end === "\n") rows.push([]);
  }
  return rows;
};

/** Read songs from an exported CSV (Exportify and similar) or from "Artist - Title" lines. */
export const parsePlaylist = (input: string): SongType[] => {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

  const [header, ...rows] = parseCsv(text);
  const names = header.map((name) => name.toLowerCase());
  const titleColumn = names.findIndex((name) => ["track name", "title", "song", "name"].includes(name));
  const artistColumn = names.findIndex((name) => name.startsWith("artist"));

  const songs =
    titleColumn >= 0 && artistColumn >= 0
      ? rows.map((row) => ({
          title: row[titleColumn] ?? "",
          // The first artist is enough to find the song
          artist: (row[artistColumn] ?? "").split(/[,;]/)[0].trim(),
        }))
      : text.split("\n").map((line) => {
          const [, artist = "", title = line] = /^(.+?)\s+[-–—]\s+(.+)$/.exec(line.trim()) ?? [];
          return { artist: artist.trim(), title: title.trim() };
        });

  return songs
    .filter((song) => song.title && !/^(https?:|spotify:)/.test(song.title))
    .map((song) => ({ artist: song.artist.slice(0, 200), title: song.title.slice(0, 200) }));
};
