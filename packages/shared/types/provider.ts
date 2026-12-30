import { z } from "zod";

export const SearchParamsSchema = z.object({
  q: z.string().min(1, "Query is required"),
  offset: z.number().max(1000, "Offset must be less than 1000").min(0, "Offset must be 0 or greater").default(0),
});

export const TrackParamsSchema = z.object({
  id: z.number().min(0, "ID must be 0 or greater"),
});

export const AlbumSchema = z.object({
  image: z.object({
    small: z.string(),
    thumbnail: z.string(),
    large: z.string(),
    back: z.string().nullable().optional(),
  }),
  artists: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        roles: z.array(z.string()),
      })
    )
    .optional(),
  released_at: z.number().optional(),
  title: z.string(),
  duration: z.number(),
  parental_warning: z.boolean(),
  genre: z
    .object({
      name: z.string(),
      id: z.number(),
    })
    .optional(),
  id: z.string(),
  release_date_original: z.string(),
});

export const TrackSchema = z.object({
  isrc: z.string().nullable().optional(),
  performer: z.object({
    name: z.string(),
    id: z.number(),
  }),
  composer: z
    .object({
      name: z.string(),
      id: z.number(),
    })
    .optional(),
  album: AlbumSchema,
  track_number: z.number(),
  released_at: z.number().optional(),
  title: z.string(),
  version: z.string().nullable().optional(),
  duration: z.number(),
  parental_warning: z.boolean(),
  id: z.number(),
});
export type TrackType = z.infer<typeof TrackSchema>;

export const MAX_IMPORT_SONGS = 50;

export const MatchSongsSchema = z.object({
  songs: z
    .array(z.object({ artist: z.string().max(200), title: z.string().min(1).max(200) }))
    .min(1)
    .max(MAX_IMPORT_SONGS),
});
export type SongType = z.infer<typeof MatchSongsSchema>["songs"][number];

export interface MatchSongsResponseType {
  matches: (TrackType | null)[]; // same order as the request
  failed: number; // searches that errored, so "no match" is not certain
}

export const RawSearchResponseSchema = z.object({
  data: z.object({
    tracks: z.object({
      limit: z.number(),
      offset: z.number(),
      total: z.number(),
      items: z.array(TrackSchema),
    }),
  }),
});

export const YouTubeResultsSchema = z.object({
  songs: z.array(z.object({ videoId: z.string(), title: z.string(), channel: z.string(), thumbnail: z.string() })),
  error: z.string().optional(),
});
export type YouTubeResultsType = z.infer<typeof YouTubeResultsSchema>;

export interface SuggestionsResponseType {
  /** Whose music the songs are like. Left out when they are just popular on YouTube. */
  artist?: string;
  /** Without a videoId, YouTube has to be searched for the name first. */
  songs: { videoId?: string; title: string; channel: string; thumbnail: string }[];
}

export const StreamResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({
    url: z.string(),
  }),
});
