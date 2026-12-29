import { useCanMutate, useGlobalStore } from "@/store/global";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, type YouTubeResultsType } from "@beatsync/shared";

/** Google asks that its results say where they come from. */
export const YouTubeResults = ({ results, onSelect }: { results: YouTubeResultsType; onSelect: () => void }) => {
  const canMutate = useCanMutate();
  const socket = useGlobalStore((state) => state.socket);

  return (
    <section className="p-2">
      <h3 className="px-3 py-1 text-sm font-medium text-neutral-300">
        {canMutate ? "YouTube" : "YouTube: choose a song to ask for it"}
      </h3>
      {results.error ? (
        <p className="px-3 py-2 text-sm text-red-300">{results.error}</p>
      ) : results.songs.length === 0 ? (
        <p className="px-3 py-2 text-sm text-neutral-400">No songs found on YouTube</p>
      ) : (
        <ul>
          {results.songs.map((song) => (
            <li key={song.videoId}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()} // keeps focus in the search box, or the list closes first
                onClick={() => {
                  if (!socket) return;
                  sendWSRequest({
                    ws: socket,
                    request: { type: ClientActionEnum.enum.ADD_YOUTUBE_SONG, videoId: song.videoId },
                  });
                  onSelect();
                }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left outline-none hover:bg-neutral-800 focus-visible:bg-neutral-800 focus-visible:ring-2 focus-visible:ring-neutral-400"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- small external thumbnail, nothing to optimize */}
                <img src={song.thumbnail} alt="" className="h-10 w-14 shrink-0 rounded bg-neutral-800 object-cover" />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-white">{song.title}</span>
                  <span className="block truncate text-xs text-neutral-400">{song.channel}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
