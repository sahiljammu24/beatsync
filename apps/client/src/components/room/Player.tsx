import { cn, extractFileNameFromUrl, formatTime, splitSongName } from "@/lib/utils";
import { toggleMicrophone } from "@/lib/voiceCall";
import { useCanMutate, useGlobalStore, useLiveStreamer } from "@/store/global";
import { Pause, Play, Repeat, Shuffle, SkipBack, SkipForward } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Artwork } from "../Artwork";
import { Slider } from "../ui/slider";

interface PlayerProps {
  /** Given where phones and tablets show a slim bar. Pressing the song opens the rest of the controls. */
  onExpand?: () => void;
}

export const Player = ({ onExpand }: PlayerProps) => {
  const canMutate = useCanMutate();
  const liveStreamer = useLiveStreamer();
  const isPlaying = useGlobalStore((state) => state.isPlaying);
  const getCurrentTrackPosition = useGlobalStore((state) => state.getCurrentTrackPosition);
  const audioSourceCount = useGlobalStore((state) => state.audioSources.length);
  const selectedAudioUrl = useGlobalStore((state) => state.selectedAudioUrl);
  const hasSelectedTrack = useGlobalStore((state) =>
    state.audioSources.some((it) => it.source.url === state.selectedAudioUrl)
  );
  const currentTime = useGlobalStore((state) => state.currentTime);
  const skipToNextTrack = useGlobalStore((state) => state.skipToNextTrack);
  const skipToPreviousTrack = useGlobalStore((state) => state.skipToPreviousTrack);
  const isShuffled = useGlobalStore((state) => state.isShuffled);
  const toggleShuffle = useGlobalStore((state) => state.toggleShuffle);
  const trackDuration = useGlobalStore((state) => state.duration);

  // Local state for slider
  const [sliderPosition, setSliderPosition] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  // Refs for smooth animation without re-renders
  const currentPositionRef = useRef(0);
  const animationFrameRef = useRef<number>(0);
  // Track the last value from onValueChange so we can use it as a fallback
  // when onValueCommit gets swallowed by React batching (quick clicks)
  const pendingSeekRef = useRef<number | null>(null);

  // Sync with currentTime when paused or changed externally
  useEffect(() => {
    if (!isPlaying) {
      const newPosition = currentTime;
      currentPositionRef.current = newPosition;
      // Use queueMicrotask to avoid synchronous setState in effect body
      queueMicrotask(() => {
        setSliderPosition(newPosition);
      });
    }
  }, [currentTime, isPlaying]);

  // Smooth position updates using requestAnimationFrame
  useEffect(() => {
    if (!isPlaying) return;

    let lastUpdateTime = performance.now();

    const animate = () => {
      if (isDragging) {
        // Continue animation but don't update slider
        animationFrameRef.current = requestAnimationFrame(animate);
        return;
      }

      const currentPosition = getCurrentTrackPosition();
      currentPositionRef.current = currentPosition;

      // Only update React state periodically to reduce re-renders
      // Update every ~250ms for visual feedback, but track internally at 60fps
      const now = performance.now();
      if (now - lastUpdateTime > 250) {
        setSliderPosition(currentPosition);
        lastUpdateTime = now;
      }

      // Continue animation
      animationFrameRef.current = requestAnimationFrame(animate);
    };

    // Start animation
    animationFrameRef.current = requestAnimationFrame(animate);

    // Cleanup
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [isPlaying, getCurrentTrackPosition, isDragging]);

  // Handle slider change
  const handleSliderChange = useCallback(
    (value: number[]) => {
      if (!canMutate) return;
      const position = value[0];
      setIsDragging(true);
      setSliderPosition(position);
      pendingSeekRef.current = position;
    },
    [canMutate]
  );

  // Commit the seek — called by onValueCommit or onPointerUp fallback.
  // Guarded by pendingSeekRef to prevent double-fire when both handlers run.
  const commitSeek = useCallback(() => {
    const position = pendingSeekRef.current;
    if (position === null) return;

    pendingSeekRef.current = null;
    setIsDragging(false);
    setSliderPosition(position);
    currentPositionRef.current = position;

    const { isPlaying: currentlyPlaying, broadcastPlay: play } = useGlobalStore.getState();

    if (currentlyPlaying) {
      play(position);
    } else {
      useGlobalStore.setState({ currentTime: position });
    }
  }, []);

  // Handle slider release - seek to that position
  const handleSliderCommit = () => {
    if (!canMutate) return;
    commitSeek();
  };

  // Fallback for when onValueCommit gets swallowed by React batching.
  // Radix compares the controlled `values` prop (stale due to batching) against
  // the value captured at pointerDown — if they match, onValueCommit never fires.
  const handlePointerUp = useCallback(() => {
    commitSeek();
  }, [commitSeek]);

  const handlePlay = () => {
    if (!canMutate) return;
    const state = useGlobalStore.getState();
    if (state.isPlaying) {
      state.broadcastPause();
    } else {
      state.broadcastPlay();
    }
  };

  const handleSkipBack = useCallback(() => {
    if (!canMutate) return;
    if (!isShuffled) {
      skipToPreviousTrack();
    }
  }, [canMutate, skipToPreviousTrack, isShuffled]);

  const handleSkipForward = useCallback(() => {
    if (!canMutate) return;
    skipToNextTrack();
  }, [canMutate, skipToNextTrack]);

  const handleShuffle = () => {
    if (!canMutate) return;
    toggleShuffle();
  };

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // A button reached with the keyboard keeps its own space key
      if (e.target instanceof HTMLElement && e.target.matches("button:focus-visible, [role=tab]:focus-visible")) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target as HTMLElement).isContentEditable
      ) {
        return;
      }
      if (e.code === "KeyM" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) toggleMicrophone();
      if (e.code === "Space") {
        e.preventDefault();
        if (canMutate) {
          handlePlay();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  });

  const isMini = !!onExpand;
  const song = hasSelectedTrack && !liveStreamer ? splitSongName(extractFileNameFromUrl(selectedAudioUrl)) : null;

  return (
    <div className="w-full flex justify-center">
      <div
        className={cn(
          "w-full max-w-[37rem]",
          isMini &&
            "max-lg:grid max-lg:max-w-none max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-center max-lg:gap-x-2"
        )}
      >
        {/* Beside the controls on wide screens, above them otherwise */}
        <div
          className={cn(
            "relative mb-2 flex items-center justify-center gap-3 px-8 text-sm xl:absolute xl:inset-y-0 xl:left-6 xl:mb-0 xl:w-72 xl:justify-start xl:px-0",
            isMini && "max-lg:mb-0 max-lg:min-h-11 max-lg:justify-start max-lg:px-0",
            liveStreamer || hasSelectedTrack ? "font-medium text-white" : "text-neutral-400"
          )}
        >
          {song && (
            <Artwork
              url={selectedAudioUrl}
              className={cn("hidden rounded-lg xl:flex xl:size-14", isMini && "max-lg:flex max-lg:size-10")}
            />
          )}
          <span className={cn("min-w-0", !isMini && "max-lg:text-center")}>
            <span className="block truncate xl:line-clamp-2 xl:whitespace-normal">
              {liveStreamer
                ? `Live sound from ${liveStreamer.username}`
                : (song?.title ?? (audioSourceCount > 0 ? "Pick a track to play" : "Queue is empty"))}
            </span>
            {song?.artist && (
              <span className="block truncate text-xs font-normal text-neutral-400 lg:max-xl:hidden">
                {song.artist}
              </span>
            )}
          </span>
          {isMini && (
            <button
              type="button"
              aria-label="Open the full player"
              onClick={onExpand}
              className="absolute inset-0 cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-neutral-400 lg:hidden"
            />
          )}
        </div>
        {!canMutate && (
          <p
            className={cn(
              "-mt-1 mb-2 text-center text-xs text-neutral-400",
              isMini && "max-lg:order-1 max-lg:col-span-2 max-lg:mt-1 max-lg:mb-0"
            )}
          >
            Only admins can control the music
          </p>
        )}
        <div
          className={cn("flex items-center justify-center gap-4 mb-2 md:gap-3", isMini && "max-lg:mb-0 max-lg:gap-1")}
        >
          <button
            className={cn(
              isMini && "max-lg:hidden",
              "p-2 text-neutral-400 hover:text-white transition-colors cursor-pointer hover:scale-105 duration-200 disabled:opacity-50 disabled:cursor-not-allowed",
              isShuffled && "text-primary-400",
              !canMutate && "opacity-50 cursor-not-allowed"
            )}
            aria-label="Shuffle"
            aria-pressed={isShuffled}
            title="Shuffle"
            onClick={handleShuffle}
            disabled={audioSourceCount <= 1 || !canMutate}
          >
            <div className="relative">
              <Shuffle className={cn("size-4 relative", isShuffled ? "text-primary-400" : "text-current")} />
              {isShuffled && (
                <div className="absolute w-1 h-1 bg-primary-400 rounded-full bottom-0 top-4.5 left-1/2 transform -translate-x-1/2 translate-y-1/2"></div>
              )}
            </div>
          </button>
          <button
            className={cn(
              "p-2 text-neutral-400 hover:text-white transition-colors cursor-pointer hover:scale-105 duration-200 disabled:opacity-50 disabled:cursor-not-allowed",
              isMini && "max-sm:hidden",
              !canMutate && "opacity-50 cursor-not-allowed"
            )}
            aria-label="Previous track"
            title="Previous track"
            onClick={handleSkipBack}
            disabled={isShuffled || audioSourceCount <= 1 || !canMutate}
          >
            <SkipBack className="w-7 h-7 md:w-5 md:h-5 fill-current" />
          </button>
          <button
            className={cn(
              "bg-primary text-primary-foreground rounded-full p-3 hover:scale-105 transition-transform cursor-pointer duration-200 disabled:opacity-50 disabled:cursor-not-allowed",
              !canMutate && "opacity-50 cursor-not-allowed"
            )}
            aria-label={isPlaying ? "Pause" : "Play"}
            title={isPlaying ? "Pause (space)" : "Play (space)"}
            onClick={handlePlay}
            disabled={!canMutate || audioSourceCount === 0}
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 md:w-4 md:h-4 fill-current stroke-1" />
            ) : (
              <Play className="w-5 h-5 md:w-4 md:h-4 fill-current" />
            )}
          </button>
          <button
            className={cn(
              "p-2 text-neutral-400 hover:text-white transition-colors cursor-pointer hover:scale-105 duration-200 disabled:opacity-50 disabled:cursor-not-allowed",
              !canMutate && "opacity-50 cursor-not-allowed"
            )}
            aria-label="Next track"
            title="Next track"
            onClick={handleSkipForward}
            disabled={audioSourceCount <= 1 || !canMutate}
          >
            <SkipForward className="w-7 h-7 md:w-5 md:h-5 fill-current" />
          </button>
          {/* The queue always repeats, so this is a status, not a control. A single song just stops */}
          <div
            role="img"
            aria-label="The queue repeats"
            title="The queue repeats"
            className={cn("p-2", audioSourceCount <= 1 && "invisible", isMini && "max-lg:hidden")}
          >
            <div className="relative">
              <Repeat className="w-4 h-4 relative text-primary-400" />
              <div className="absolute w-1 h-1 bg-primary-400 rounded-full bottom-0 top-4.5 left-1/2 transform -translate-x-1/2 translate-y-1/2"></div>
            </div>
          </div>
        </div>
        <div className={cn("flex items-center gap-0", isMini && "max-lg:order-2 max-lg:col-span-2")}>
          <span className="text-xs text-muted-foreground min-w-11 select-none">{formatTime(sliderPosition)}</span>
          <Slider
            aria-label="Seek"
            value={[sliderPosition]}
            min={0}
            max={trackDuration || 1} // Prevent max=0 which causes rendering issues
            step={0.01}
            onValueChange={handleSliderChange}
            onValueCommit={handleSliderCommit}
            onPointerUp={handlePointerUp}
            disabled={!canMutate || trackDuration <= 0}
            className={cn("dial-ticks h-6", !canMutate && "opacity-50")}
          />
          <span className="text-xs text-muted-foreground min-w-11 text-right select-none">
            {trackDuration > 0 ? formatTime(trackDuration) : ""}
          </span>
        </div>
      </div>
    </div>
  );
};
