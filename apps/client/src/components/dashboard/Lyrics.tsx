import { getCurrentLineIndex, type LrcLine } from "@/lib/lrc";
import { pickLyrics, searchLyrics, type Lyrics as LyricsType } from "@/lib/lyrics";
import { cn, extractFileNameFromUrl } from "@/lib/utils";
import { useGlobalStore } from "@/store/global";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

const TICK_MS = 200;
const HANDS_OFF_MS = 4000; // after scrolling by hand

/** Asks only while the lyrics are open, since it tells LRCLIB the song's name. */
export const useLyrics = (isOpen: boolean) => {
  const url = useGlobalStore((state) => state.selectedAudioUrl);
  const duration = useGlobalStore((state) => state.duration);
  const name = url && extractFileNameFromUrl(url);
  const { data, isError, isLoading } = useQuery({
    queryKey: ["lyrics", name],
    queryFn: () => searchLyrics(name),
    enabled: isOpen && !!name,
    staleTime: Infinity,
    retry: 1,
  });
  const lyrics = isOpen && data ? pickLyrics(data, name, duration) : null;
  const message = isLoading
    ? "Looking for lyrics..."
    : isError
      ? "Couldn't load the lyrics."
      : "No lyrics found for this song.";
  return { lyrics, message: isOpen && name ? message : null };
};

const SyncedLines = ({ lines }: { lines: LrcLine[] }) => {
  const [current, setCurrent] = useState(-1);
  // Videos often have an intro the lyrics don't know about
  const [delay, setDelay] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const touchedAt = useRef(0);

  useEffect(() => {
    const tick = () => {
      const timeSeconds = useGlobalStore.getState().getCurrentTrackPosition() - delay;
      setCurrent(getCurrentLineIndex({ lines, timeSeconds }));
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [lines, delay]);

  useEffect(() => {
    const list = listRef.current;
    const line = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !line || Date.now() - touchedAt.current < HANDS_OFF_MS) return;
    list.scrollTo({ top: line.offsetTop - (list.clientHeight - line.clientHeight) / 2, behavior: "smooth" });
  }, [current]);

  const handleTouch = () => {
    touchedAt.current = Date.now();
  };

  return (
    <>
      <div
        ref={listRef}
        onWheel={handleTouch}
        onTouchMove={handleTouch}
        className="relative min-h-0 flex-1 overflow-y-auto py-6"
      >
        {lines.map((line, index) => (
          <button
            key={index}
            type="button"
            aria-current={index === current || undefined}
            onClick={() => {
              touchedAt.current = 0;
              setDelay(useGlobalStore.getState().getCurrentTrackPosition() - line.time);
            }}
            className={cn(
              "block w-full cursor-pointer rounded-md px-3 py-1.5 text-left text-xl font-semibold text-balance outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-400 lg:text-2xl",
              index === current ? "text-white" : "text-neutral-500 hover:text-neutral-300"
            )}
          >
            {line.text}
          </button>
        ))}
      </div>
      <p className="px-3 pt-2 text-xs text-neutral-400">Not in time? Tap the line you hear. Lyrics from LRCLIB.</p>
    </>
  );
};

export const Lyrics = ({ lyrics }: { lyrics: LyricsType }) => (
  <section aria-label="Lyrics" className="flex min-h-0 flex-1 flex-col px-2 pb-2 lg:max-w-xl lg:px-6">
    {"lines" in lyrics ? (
      <SyncedLines lines={lyrics.lines} />
    ) : (
      <>
        <p className="min-h-0 flex-1 overflow-y-auto px-3 py-6 text-lg whitespace-pre-line text-neutral-200">
          {lyrics.text}
        </p>
        <p className="px-3 pt-2 text-xs text-neutral-400">These don&apos;t follow the song. Lyrics from LRCLIB.</p>
      </>
    )}
  </section>
);
