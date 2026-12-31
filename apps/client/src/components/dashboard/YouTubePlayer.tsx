"use client";

import { cn } from "@/lib/utils";
import { isVideoStuck, mountVideoPlayer, STEER_INTERVAL_MS, steerVideo, type VideoGoal } from "@/lib/youtube";
import { getFilteredOutputLatencyMs, useGlobalStore } from "@/store/global";
import { getYouTubeId } from "@beatsync/shared";
import { Eye, EyeOff, GripHorizontal, Maximize2, Minimize2 } from "lucide-react";
import { motion, useDragControls, useMotionValue } from "motion/react";
import { useEffect, useRef, useState, type RefObject } from "react";

const getGoal = (): VideoGoal | null => {
  const { audioPlayer, isPlaying, isInitingSystem, playbackStartTime, playbackOffset, ...state } =
    useGlobalStore.getState();
  if (!audioPlayer?.videoId || !isPlaying || isInitingSystem) return null;
  // Songs start early by the speaker delay, but YouTube already reports the moment being heard
  const elapsed = audioPlayer.audioContext.currentTime - playbackStartTime - getFilteredOutputLatencyMs() / 1000;
  return {
    videoId: audioPlayer.videoId,
    position: playbackOffset + elapsed,
    offset: playbackOffset,
    run: playbackStartTime,
    volume: state.getCurrentGainValue(),
  };
};

/** Shown while a YouTube song is selected. YouTube requires its player to stay visible, at least 200px each way. */
export const YouTubePlayer = ({
  isFullScreen,
  hasLyrics,
  isMinimized,
  onToggleSize,
  isHidden,
  onToggleHidden,
  area,
}: {
  isFullScreen: boolean;
  hasLyrics: boolean;
  isMinimized: boolean;
  onToggleSize: () => void;
  /** YouTube forbids sound from a hidden player, so this device also stops playing */
  isHidden: boolean;
  onToggleHidden: () => void;
  /** Where the small video can be dragged */
  area: RefObject<HTMLDivElement | null>;
}) => {
  const isSmall = isMinimized && !isFullScreen && !isHidden;
  const drag = useDragControls();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sizeLabel = isMinimized ? "Make the video bigger" : "Make the video smaller";
  const host = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);
  const isSelected = useGlobalStore((state) => !!getYouTubeId(state.selectedAudioUrl));

  useEffect(() => mountVideoPlayer(host.current!), []);

  useEffect(() => {
    const timer = setInterval(() => {
      steerVideo(isHidden ? null : getGoal());
      setIsStuck(isVideoStuck());
    }, STEER_INTERVAL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [isHidden]);

  return (
    <motion.div
      drag={isSmall}
      dragControls={drag}
      dragListener={false}
      dragMomentum={false}
      dragElastic={0}
      dragConstraints={area}
      style={{ x: isSmall ? x : 0, y: isSmall ? y : 0 }}
      className={cn(
        // Only restyled for full screen: moving the player in the page would reload it
        isFullScreen
          ? cn("flex min-h-0 flex-1 flex-col", hasLyrics && "max-lg:flex-none")
          : isSmall
            ? // Clear of the chat box on phones
              "absolute right-3 bottom-20 z-20 w-[208px] overflow-hidden rounded-md border border-neutral-700 bg-neutral-950 shadow-lg lg:right-auto lg:bottom-3 lg:left-3"
            : "relative shrink-0 bg-neutral-950 lg:absolute lg:bottom-3 lg:left-3 lg:w-[296px]",
        !isSelected && "hidden"
      )}
    >
      {!isFullScreen && (
        <div className="flex h-8 items-center text-neutral-300">
          {isSmall && (
            <div
              title="Drag to move the video"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId); // or the video takes over the drag
                drag.start(event);
              }}
              className="flex h-full flex-1 cursor-grab touch-none items-center pl-3 active:cursor-grabbing"
            >
              <GripHorizontal className="size-4" aria-hidden />
            </div>
          )}
          {isHidden && (
            <p role="status" className="min-w-0 flex-1 truncate pl-3 text-xs">
              Video hidden, silent here
            </p>
          )}
          <button
            type="button"
            onClick={onToggleHidden}
            title={isHidden ? undefined : "Hide the video and silence it on this device"}
            className="ml-auto flex h-full shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-inset"
          >
            {isHidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
            {isHidden ? "Show" : "Hide"}
          </button>
          <button
            type="button"
            aria-label={sizeLabel}
            title={sizeLabel}
            onClick={onToggleSize}
            className={cn(
              "flex h-full w-11 shrink-0 cursor-pointer items-center justify-center rounded-md outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-neutral-400 focus-visible:ring-inset",
              isHidden && "hidden"
            )}
          >
            {isMinimized ? <Maximize2 className="size-4" /> : <Minimize2 className="size-4" />}
          </button>
        </div>
      )}
      {isStuck && (
        <p role="status" className="px-3 py-2 text-center text-sm text-primary-300">
          Not playing here? Tap the video once.
        </p>
      )}
      <div
        ref={host}
        className={cn(
          "w-full overflow-hidden bg-black",
          isHidden && "hidden",
          isFullScreen
            ? cn("min-h-[200px] flex-1", hasLyrics && "max-lg:aspect-video max-lg:flex-none")
            : cn("h-[200px]", !isSmall && "lg:rounded-md")
        )}
      />
    </motion.div>
  );
};
