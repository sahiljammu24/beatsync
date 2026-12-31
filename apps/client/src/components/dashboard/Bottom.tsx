import { Maximize2, MicVocal, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ReactNode } from "react";
import { Player } from "../room/Player";
import { GlobalVolumeControl } from "./GlobalVolumeControl";
import { MetronomeSound } from "./Metronome";
import { ReactionBar } from "./Reactions";
import { TalkButton } from "./WalkieTalkie";

interface BottomProps {
  children?: ReactNode;
  isFullScreen?: boolean;
  onToggleFullScreen?: () => void;
  hasLyricsOpen?: boolean;
  onToggleLyrics?: () => void;
}

export const Bottom = ({ children, isFullScreen, onToggleFullScreen, hasLyricsOpen, onToggleLyrics }: BottomProps) => {
  const isMini = !!onToggleFullScreen && !isFullScreen;
  const label = isFullScreen ? "Exit full screen" : "Full screen";
  return (
    <div
      className={cn(
        "relative z-10 shrink-0 border-t border-neutral-800 bg-neutral-950 p-4 pb-safe-plus-4",
        isMini && "max-lg:px-3 max-lg:pt-2"
      )}
    >
      <MetronomeSound />
      {isFullScreen && <ReactionBar className="-mt-2 mb-3 -ml-2 lg:justify-center" />}
      <div className="flex items-center justify-between max-w-7xl mx-auto">
        <div className="min-w-0 flex-1 max-w-3xl mx-auto">
          <Player onExpand={isMini ? onToggleFullScreen : undefined} />
        </div>
        <div className="absolute top-2 right-2 flex items-center gap-2 lg:top-auto lg:right-6">
          <div className="hidden lg:block">
            <GlobalVolumeControl />
          </div>
          {isFullScreen && <TalkButton />}
          {isFullScreen && (
            <button
              type="button"
              aria-label="Lyrics"
              title="Lyrics"
              aria-pressed={hasLyricsOpen}
              onClick={onToggleLyrics}
              className={cn(
                "cursor-pointer rounded-md p-2.5 transition-colors",
                hasLyricsOpen ? "bg-white/10 text-primary-400" : "text-neutral-400 hover:text-white"
              )}
            >
              <MicVocal className="size-4" />
            </button>
          )}
          {onToggleFullScreen && (
            <button
              type="button"
              aria-label={label}
              title={label}
              onClick={onToggleFullScreen}
              className={cn(
                "cursor-pointer rounded-md p-2.5 text-neutral-400 transition-colors hover:text-white",
                isMini && "max-lg:hidden" // the song itself opens it
              )}
            >
              {isFullScreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
};
