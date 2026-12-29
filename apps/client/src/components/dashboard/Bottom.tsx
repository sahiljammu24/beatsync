import { Maximize2, Minimize2 } from "lucide-react";
import { ReactNode } from "react";
import { Player } from "../room/Player";
import { GlobalVolumeControl } from "./GlobalVolumeControl";
import { MetronomeSound } from "./Metronome";

interface BottomProps {
  children?: ReactNode;
  isFullScreen?: boolean;
  onToggleFullScreen?: () => void;
}

export const Bottom = ({ children, isFullScreen, onToggleFullScreen }: BottomProps) => {
  const label = isFullScreen ? "Exit full screen" : "Full screen";
  return (
    <div className="relative z-10 shrink-0 border-t border-neutral-800 bg-neutral-950 p-4 pb-safe-plus-4">
      <MetronomeSound />
      <div className="flex items-center justify-between max-w-7xl mx-auto">
        <div className="min-w-0 flex-1 max-w-3xl mx-auto">
          <Player />
        </div>
        <div className="absolute top-2 right-2 flex items-center gap-2 lg:top-auto lg:right-6">
          <div className="hidden lg:block">
            <GlobalVolumeControl />
          </div>
          {onToggleFullScreen && (
            <button
              type="button"
              aria-label={label}
              title={label}
              onClick={onToggleFullScreen}
              className="cursor-pointer rounded-md p-2.5 text-neutral-400 transition-colors hover:text-white"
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
