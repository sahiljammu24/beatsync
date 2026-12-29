import {
  RawSearchResponseSchema,
  SearchParamsSchema,
  StreamResponseSchema,
  TrackParamsSchema,
} from "@beatsync/shared/";
import { z } from "zod";

const AUDIUS_API = "https://api.audius.co/v1/tracks";
// Clients decode whole tracks into memory, so hour-long mixes would crash phones
const MAX_TRACK_SECONDS = 15 * 60;

const AudiusSearchSchema = z.object({
  data: z.array(
    z.object({
      track_id: z.number(),
      title: z.string(),
      duration: z.number(),
      is_streamable: z.boolean(),
      is_stream_gated: z.boolean(),
      release_date: z.string().nullish(),
      artwork: z.object({ "150x150": z.string().nullish(), "480x480": z.string().nullish() }).nullish(),
      user: z.object({ name: z.string() }),
    })
  ),
});

/** Convert an Audius search response to the shape the client already renders. */
export const fromAudius = (json: unknown): z.infer<typeof RawSearchResponseSchema> => {
  const items = AudiusSearchSchema.parse(json)
    .data.filter((t) => t.is_streamable && !t.is_stream_gated && t.duration <= MAX_TRACK_SECONDS)
    .map((t) => ({
      id: t.track_id,
      title: t.title,
      duration: t.duration,
      track_number: 1,
      parental_warning: false,
      performer: { id: 0, name: t.user.name },
      album: {
        id: String(t.track_id),
        title: t.title,
        duration: t.duration,
        parental_warning: false,
        release_date_original: t.release_date ?? "",
        image: {
          thumbnail: t.artwork?.["150x150"] ?? "",
          small: t.artwork?.["150x150"] ?? "",
          large: t.artwork?.["480x480"] ?? "",
        },
      },
    }));
  // shortcut: one page of results, add paging when people need to dig deeper
  return { data: { tracks: { items, offset: 0, limit: items.length, total: items.length } } };
};

export class MusicProviderManager {
  private providerUrl: string | undefined;

  constructor() {
    // Lazy initialization - don't throw in constructor for test compatibility
    this.providerUrl = process.env.PROVIDER_URL;
  }

  async search(query: string, offset = 0): Promise<z.infer<typeof RawSearchResponseSchema>> {
    try {
      const { q, offset: validOffset } = SearchParamsSchema.parse({
        q: query,
        offset,
      });

      if (!this.providerUrl) {
        const params = new URLSearchParams({ query: q, limit: "50", app_name: "beatsync" });
        const response = await fetch(`${AUDIUS_API}/search?${params}`, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        return fromAudius(await response.json());
      }

      const searchUrl = new URL("/api/search", this.providerUrl);
      searchUrl.searchParams.set("q", q);
      searchUrl.searchParams.set("offset", validOffset.toString());

      const response = await fetch(searchUrl.toString());

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: unknown = await response.json();

      return RawSearchResponseSchema.parse(data);
    } catch (error) {
      throw new Error(`Search failed: ${error instanceof Error ? error.message : "Unknown error"}`, { cause: error });
    }
  }

  async stream(trackId: number) {
    try {
      const { id } = TrackParamsSchema.parse({ id: trackId });

      if (!this.providerUrl) {
        return { success: true, data: { url: `${AUDIUS_API}/${id}/stream?app_name=beatsync` } };
      }

      const streamUrl = new URL("/api/track", this.providerUrl);
      streamUrl.searchParams.set("id", id.toString());

      const response = await fetch(streamUrl.toString());

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: unknown = await response.json();

      return StreamResponseSchema.parse(data);
    } catch (error) {
      throw new Error(`Download failed: ${error instanceof Error ? error.message : "Unknown error"}`, { cause: error });
    }
  }
}

// Export singleton instance
export const MUSIC_PROVIDER_MANAGER = new MusicProviderManager();
