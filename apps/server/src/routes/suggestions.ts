import { findSimilarSongs } from "@/lib/similarSongs";
import { suggestSongs } from "@/lib/youtubeSearch";
import { errorResponse, jsonResponse } from "@/utils/responses";
import { SuggestionsSchema, type SuggestionsResponseType } from "@beatsync/shared";

/** POST, so the sign-in stays out of the address and its logs. */
export const handleSuggestions = async (req: Request) => {
  if (req.method !== "POST") return errorResponse("Method not allowed", 405);
  const parsed = SuggestionsSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Invalid request", 400);
  const { country, accessToken, videoId, title } = parsed.data;

  const similar = title
    ? await findSimilarSongs(title).catch((error: unknown) => {
        console.error("Finding similar songs failed:", error);
        return null;
      })
    : null;
  const answer: SuggestionsResponseType = similar ?? { songs: await suggestSongs(country, accessToken, videoId) };
  return jsonResponse(answer);
};
