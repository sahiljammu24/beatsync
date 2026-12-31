"use client";
import { fetchSuggestions } from "@/lib/api";
import { extractFileNameFromUrl } from "@/lib/utils";
import { useCanMutate, useGlobalStore } from "@/store/global";
import { useSuggestionStore } from "@/store/suggestions";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, getYouTubeId, type SuggestionsResponseType } from "@beatsync/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { MessageCircle, Plus } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Skeleton } from "../ui/skeleton";

const NOTE =
  "flex items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-900/60 p-3 text-xs text-neutral-400";

type SuggestionType = SuggestionsResponseType["songs"][number];

/** Leaves out endings like "(Remastered)", which the same song often has only in one place. */
const toBareName = (name: string) =>
  name
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .trim()
    .toLowerCase();

/** Songs that sound like the one last played, added or moved, or popular ones when its artist isn't known. */
export const Suggestions = () => {
  const canMutate = useCanMutate();
  const socket = useGlobalStore((state) => state.socket);
  const audioSources = useGlobalStore((state) => state.audioSources);
  const url = useSuggestionStore((state) => state.url);
  const listRef = useRef<HTMLUListElement>(null);
  const country = useGlobalStore((state) => state.currentUser?.location?.countryCode);

  const videoId = (url && getYouTubeId(url)) || undefined;
  const title = url && extractFileNameFromUrl(url).slice(0, 200);

  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["suggestions", country, url],
    queryFn: () => fetchSuggestions({ country, title, videoId }),
    staleTime: 5 * 60_000,
    retry: 1,
    placeholderData: keepPreviousData,
  });
  // New suggestions start from the first one
  useEffect(() => {
    listRef.current?.scrollTo({ left: 0 });
  }, [data]);

  const queue = audioSources.map(({ source }) => ({
    id: getYouTubeId(source.url),
    name: extractFileNameFromUrl(source.url).toLowerCase(),
  }));
  const isQueued = (song: SuggestionType) =>
    song.videoId
      ? queue.some(({ id }) => id === song.videoId)
      : queue.some(({ name }) => name.includes(toBareName(song.title)) && name.includes(song.channel.toLowerCase()));
  const songs = data?.songs.filter((song) => !isQueued(song)).slice(0, 20);

  const handlePick = ({ videoId, title, channel }: SuggestionType) => {
    if (!socket) return;
    if (videoId) {
      sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.ADD_YOUTUBE_SONG, videoId } });
      return;
    }
    // Only known by name, so the server finds it on YouTube
    sendWSRequest({
      ws: socket,
      request: {
        type: ClientActionEnum.enum.ADD_SONG_BY_NAME,
        name: `${channel} ${title}`.slice(0, 200),
      },
    });
    toast.info(`Finding ${title} on YouTube`);
  };

  const source = data?.artist ? `Like ${data.artist}, from Deezer` : "From YouTube";
  const Icon = canMutate ? Plus : MessageCircle;

  return (
    <section className="mb-4 sm:mb-6" aria-label="Suggestions" aria-busy={isFetching}>
      <div className="mb-2 flex items-baseline gap-2 px-1">
        <h2 className="text-sm font-semibold text-white">Suggestions</h2>
        <span className="text-xs text-neutral-400">
          {canMutate || !songs?.length ? source : `${source}. Choose one to ask for it.`}
        </span>
      </div>
      {songs?.length === 0 || isError ? (
        <div className={NOTE}>
          <p className="min-w-0 flex-1">{isError ? "Couldn't load suggestions." : "Add a song to see similar ones."}</p>
          <Button
            size="sm"
            variant="secondary"
            className="cursor-pointer"
            disabled={isFetching}
            onClick={() => refetch()}
          >
            Try again
          </Button>
        </div>
      ) : (
        <ul
          ref={listRef}
          className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 scrollbar-thin max-sm:pb-0 max-sm:[scrollbar-width:none]! scrollbar-thumb-rounded-md scrollbar-thumb-muted-foreground/10 scrollbar-track-transparent lg:-mx-6 lg:scroll-px-6 lg:px-6"
        >
          {songs
            ? songs.map((song) => (
                <li key={song.videoId ?? `${song.channel} ${song.title}`} className="w-60 shrink-0 snap-start sm:w-36">
                  <button
                    type="button"
                    aria-label={`${canMutate ? "Add" : "Ask for"} ${song.title}`}
                    title={song.title}
                    onClick={() => void handlePick(song)}
                    className="group flex w-full cursor-pointer items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 sm:block"
                  >
                    <span className="relative block aspect-video overflow-hidden max-sm:w-24 max-sm:shrink-0 rounded-md bg-neutral-800">
                      {/* eslint-disable-next-line @next/next/no-img-element -- small external thumbnail, nothing to optimize */}
                      <img src={song.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
                      <span className="absolute right-1 bottom-1 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Icon className="size-4" aria-hidden />
                      </span>
                    </span>
                    <span className="block min-w-0 sm:mt-1.5">
                      <span className="line-clamp-2 text-xs font-medium text-neutral-200 group-hover:text-white">
                        {song.title}
                      </span>
                      <span className="block truncate text-xs text-neutral-400">{song.channel}</span>
                    </span>
                  </button>
                </li>
              ))
            : [0, 1, 2, 3, 4, 5].map((card) => (
                <li key={card} className="flex w-60 shrink-0 items-center gap-2.5 sm:block sm:w-36">
                  <Skeleton className="aspect-video w-24 shrink-0 sm:w-full" />
                  <Skeleton className="h-3 w-3/4 sm:mt-2" />
                </li>
              ))}
        </ul>
      )}
    </section>
  );
};
