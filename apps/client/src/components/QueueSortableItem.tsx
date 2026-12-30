import { cn, extractFileNameFromUrl, formatTime, splitSongName } from "@/lib/utils";
import { AudioSourceState, useGlobalStore } from "@/store/global";
import { removeTrack } from "@/store/removeTrack";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum } from "@beatsync/shared";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertCircle, GripVertical, Heart, Loader2, MessageCircle, Pause, Play, X } from "lucide-react";
import { motion } from "motion/react";
import { Artwork } from "./Artwork";

export const QueueSortableItem = ({
  id,
  sourceState,
  index,
  canMutate,
}: {
  id: string;
  sourceState: AudioSourceState;
  index: number;
  canMutate: boolean;
}) => {
  const getAudioDuration = useGlobalStore((state) => state.getAudioDuration);
  const selectedAudioUrl = useGlobalStore((state) => state.selectedAudioUrl);
  const changeAudioSource = useGlobalStore((state) => state.changeAudioSource);
  const broadcastPlay = useGlobalStore((state) => state.broadcastPlay);
  const broadcastPause = useGlobalStore((state) => state.broadcastPause);
  const sendChatMessage = useGlobalStore((state) => state.sendChatMessage);
  const isPlaying = useGlobalStore((state) => state.isPlaying);
  const socket = useGlobalStore((state) => state.socket);
  const clientId = useGlobalStore((state) => state.currentUser?.clientId);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const isSelected = selectedAudioUrl === sourceState.source.url;
  const isPlayingThis = isSelected && isPlaying;
  const isLoading = sourceState.status === "loading";
  const isError = sourceState.status === "error";
  const name = extractFileNameFromUrl(sourceState.source.url);
  const { title, artist } = splitSongName(name);
  const likes = sourceState.source.likes ?? [];
  const isLiked = !!clientId && likes.includes(clientId);

  const handleItemClick = (sourceState: AudioSourceState) => {
    // Don't allow interaction with loading or error tracks
    if (sourceState.status === "loading") {
      // Could show a toast here if desired
      return;
    }
    if (sourceState.status === "error") {
      // Could show error details in a toast
      return;
    }

    const source = sourceState.source;
    if (!canMutate) {
      if (!isPlayingThis) sendChatMessage(name, source.url);
      return;
    }
    if (source.url === selectedAudioUrl) {
      if (isPlaying) {
        broadcastPause();
      } else {
        broadcastPlay();
      }
    } else {
      changeAudioSource(source.url);
      broadcastPlay(0);
    }
  };

  return (
    <div ref={setNodeRef} style={style} aria-current={isSelected || undefined}>
      <motion.div
        key={sourceState.source.url}
        layout
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{
          opacity: 0,
          y: -10,
          transition: {
            duration: 0.25,
            ease: "easeInOut",
          },
        }}
        transition={
          isDragging
            ? {
                // Fast animation while dragging
                layout: {
                  duration: 0.15,
                  ease: "backOut",
                },
                opacity: {
                  duration: 0.3,
                  delay: Math.min(0.05 * index, 0.3),
                  ease: "easeOut",
                },
                y: {
                  duration: 0.3,
                  delay: Math.min(0.05 * index, 0.3),
                  ease: "easeOut",
                },
              }
            : {
                // Smooth spring for non-dragged items
                layout: {
                  type: "spring",
                  stiffness: 400,
                  damping: 45,
                  mass: 1,
                },
                opacity: {
                  duration: 0.3,
                  delay: Math.min(0.05 * index, 0.3),
                  ease: "easeOut",
                },
                y: {
                  duration: 0.3,
                  delay: Math.min(0.05 * index, 0.3),
                  ease: "easeOut",
                },
              }
        }
        className={cn(
          "flex min-h-14 items-center rounded-lg py-1.5 pr-3 pl-1 group transition-colors select-none",
          isSelected ? "bg-primary-400/15 text-white" : "text-neutral-200",
          (canMutate || !isPlayingThis) && "cursor-pointer hover:bg-white/10",
          (isLoading || isError) && "opacity-60 cursor-not-allowed",
          isDragging && "bg-neutral-700/20"
        )}
        onClick={() => handleItemClick(sourceState)}
      >
        {/* Drag handle - only shown for users who can mutate */}
        {canMutate && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Move ${name}`}
            title="Drag to reorder"
            onClick={(e) => e.stopPropagation()}
            className="cursor-grab touch-none rounded p-2 max-sm:px-1.5 text-neutral-500 hover:text-white focus-visible:text-white"
          >
            <GripVertical className="size-4" />
          </button>
        )}

        {/* Cover, with the song's state on top */}
        <div className="relative shrink-0 overflow-hidden rounded-md">
          <Artwork url={sourceState.source.url} />
          {isLoading || isError ? (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-950/70">
              {isLoading ? (
                <Loader2 className="size-4 animate-spin text-white" />
              ) : (
                <AlertCircle className="size-4 text-red-400" />
              )}
            </div>
          ) : (
            <>
              {isPlayingThis && (
                <div className="absolute inset-0 flex items-center justify-center bg-neutral-950/70">
                  <div className="flex size-4 items-end justify-center gap-[2px]">
                    <div className="h-[40%] w-[3px] bg-primary-400 animate-sound-wave-1 motion-reduce:animate-none" />
                    <div className="h-[80%] w-[3px] bg-primary-400 animate-sound-wave-2 motion-reduce:animate-none" />
                    <div className="h-[60%] w-[3px] bg-primary-400 animate-sound-wave-3 motion-reduce:animate-none" />
                  </div>
                </div>
              )}
              {(canMutate || !isPlayingThis) && (
                <button
                  type="button"
                  aria-label={`${!canMutate ? "Ask an admin to play" : isPlayingThis ? "Pause" : "Play"} ${name}`}
                  className="absolute inset-0 flex cursor-pointer items-center justify-center bg-neutral-950/80 text-white opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                >
                  {!canMutate ? (
                    <MessageCircle className="size-4" />
                  ) : isPlayingThis ? (
                    <Pause className="size-4 fill-current stroke-1" />
                  ) : (
                    <Play className="size-4 fill-current" />
                  )}
                </button>
              )}
            </>
          )}
        </div>

        {/* Track name */}
        <div className="flex-grow min-w-0 ml-3 select-none">
          <div
            className={cn(
              "line-clamp-2 text-sm font-medium wrap-anywhere select-none xl:line-clamp-1",
              isSelected && !isLoading ? "text-primary-400" : "",
              isError && "text-red-400",
              isLoading && "opacity-60"
            )}
          >
            {title}
            {isError && sourceState.error && <span className="text-xs text-red-400 ml-2">({sourceState.error})</span>}
          </div>
          {artist && <div className="truncate text-xs text-neutral-400">{artist}</div>}
        </div>

        {/* Duration & Delete Button */}
        <div className="ml-2 flex items-center gap-2 sm:ml-4">
          <motion.div
            className="text-xs text-neutral-500 select-none text-right empty:hidden sm:min-w-[3rem] sm:empty:block"
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          >
            {!isLoading && sourceState.status === "loaded" && isSelected ? (
              <motion.span
                key="duration"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
              >
                {formatTime(getAudioDuration({ url: sourceState.source.url }))}
              </motion.span>
            ) : null}
          </motion.div>

          {/* A song that is playing has had its turn */}
          {!isSelected && (
            <button
              type="button"
              aria-label={`Like ${name}`}
              aria-pressed={isLiked}
              title="Liked songs play next"
              className={cn(
                "flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1 rounded-full text-xs tabular-nums transition-colors",
                isLiked ? "text-primary-400" : "text-neutral-500 hover:text-white focus-visible:text-white"
              )}
              onClick={(e) => {
                e.stopPropagation();
                if (!socket) return;
                sendWSRequest({
                  ws: socket,
                  request: { type: ClientActionEnum.enum.LIKE_SONG, url: sourceState.source.url },
                });
              }}
            >
              <Heart className={cn("size-4", isLiked && "fill-current")} aria-hidden />
              {likes.length > 0 && (
                <span>
                  {likes.length}
                  <span className="sr-only"> {likes.length === 1 ? "like" : "likes"}</span>
                </span>
              )}
            </button>
          )}

          {/* Direct delete button */}
          {canMutate && (
            <button
              aria-label={`Remove ${name}`}
              title="Remove from queue"
              className="p-2.5 -mr-2 rounded-full text-neutral-500 hover:text-red-400 transition-colors duration-150 cursor-pointer focus-visible:text-red-400"
              onClick={(e) => {
                e.stopPropagation();
                removeTrack(sourceState.source.url);
              }}
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
};
