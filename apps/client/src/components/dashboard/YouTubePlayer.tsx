"use client";

import { cn } from "@/lib/utils";
import { isVideoStuck, mountVideoPlayer, STEER_INTERVAL_MS, steerVideo, type VideoGoal } from "@/lib/youtube";
import { getFilteredOutputLatencyMs, useGlobalStore } from "@/store/global";
import { getYouTubeId } from "@beatsync/shared";
import { useEffect, useRef, useState } from "react";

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
export const YouTubePlayer = ({ isFullScreen, hasLyrics }: { isFullScreen: boolean; hasLyrics: boolean }) => {
  const host = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);
  const isSelected = useGlobalStore((state) => !!getYouTubeId(state.selectedAudioUrl));

  useEffect(() => {
    const unmount = mountVideoPlayer(host.current!);
    const timer = setInterval(() => {
      steerVideo(getGoal());
      setIsStuck(isVideoStuck());
    }, STEER_INTERVAL_MS);
    return () => {
      clearInterval(timer);
      unmount();
    };
  }, []);

  return (
    <div
      className={cn(
        // Only restyled for full screen: moving the player in the page would reload it
        isFullScreen
          ? cn("flex min-h-0 flex-1 flex-col", hasLyrics && "max-lg:flex-none")
          : "shrink-0 bg-neutral-950 lg:absolute lg:bottom-3 lg:left-3 lg:w-[296px]",
        !isSelected && "hidden"
      )}
    >
      {isStuck && (
        <p role="status" className="px-3 py-2 text-center text-sm text-primary-300">
          Not playing here? Tap the video once.
        </p>
      )}
      <div
        ref={host}
        className={cn(
          "w-full overflow-hidden bg-black",
          isFullScreen
            ? cn("min-h-[200px] flex-1", hasLyrics && "max-lg:aspect-video max-lg:flex-none")
            : "h-[200px] lg:rounded-md"
        )}
      />
    </div>
  );
};
