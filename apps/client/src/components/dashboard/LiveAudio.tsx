"use client";
import { canShareSound, endLive, startSharing } from "@/lib/liveAudio";
import { cn } from "@/lib/utils";
import { useGlobalStore, useLiveStreamer } from "@/store/global";
import { Radio } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";

const NUDGE_STEP_MS = 10;

const LevelMeter = () => {
  const level = useGlobalStore((state) => state.liveLevel);
  return (
    <div className="flex h-5 shrink-0 items-end gap-0.5" aria-hidden>
      {[1, 2, 3, 4, 5].map((bar) => (
        <span
          key={bar}
          style={{ height: `${bar * 20}%` }}
          className={cn("w-1 rounded-sm", level >= bar ? "bg-primary-400" : "bg-neutral-700")}
        />
      ))}
    </div>
  );
};

const LiveTiming = () => {
  const nudge = useGlobalStore((state) => state.nudge);
  const nudgeOffsetMs = useGlobalStore((state) => state.nudgeOffsetMs);
  return (
    <div className="mt-3 flex items-center gap-2 border-t border-neutral-800 pt-3 text-xs">
      <span className="flex-1 text-neutral-400">
        Is this device out of step?
        <span className="ml-2 tabular-nums text-neutral-300">
          {nudgeOffsetMs > 0 && `${nudgeOffsetMs}ms earlier`}
          {nudgeOffsetMs < 0 && `${-nudgeOffsetMs}ms later`}
        </span>
      </span>
      <Button size="sm" variant="secondary" onClick={() => nudge({ amountMs: NUDGE_STEP_MS })}>
        Earlier
      </Button>
      <Button size="sm" variant="secondary" onClick={() => nudge({ amountMs: -NUDGE_STEP_MS })}>
        Later
      </Button>
    </div>
  );
};

export const LiveAudio = () => {
  const currentUser = useGlobalStore((state) => state.currentUser);
  const isSilent = useGlobalStore((state) => state.isLiveSilent);
  const streamer = useLiveStreamer();
  const isMe = !!streamer && streamer.clientId === currentUser?.clientId;
  const isAdmin = !!currentUser?.isAdmin;

  if (!streamer && !(isAdmin && canShareSound())) return null;

  const handleStart = async () => {
    try {
      await startSharing();
    } catch (error) {
      // Closing the browser's picker is not a failure
      if (error instanceof DOMException && error.name === "NotAllowedError") return;
      toast.error(error instanceof Error ? error.message : "Couldn't share sound");
    }
  };

  let title = "Share live sound";
  let hint = "Pick a browser tab, not a window or screen, and turn on its audio.";
  if (streamer) {
    title = isMe ? "You're sharing live sound" : `${streamer.username} is sharing live sound`;
    hint = "Playing a song from the queue ends it.";
    if (isSilent) {
      hint = isMe
        ? "No sound is coming from the tab. Check that it's playing. Copy-protected tabs stay silent."
        : "No sound right now.";
    }
  }

  return (
    <div className="m-3 rounded-lg border border-neutral-800 bg-neutral-950/40 p-3 text-sm">
      <div className="flex items-center gap-3">
        {streamer ? <LevelMeter /> : <Radio className="size-5 shrink-0 text-neutral-400" />}
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="font-medium break-words text-white">{title}</p>
          <p className={cn("text-xs", streamer && isSilent ? "text-red-300" : "text-neutral-400")}>{hint}</p>
        </div>
        {streamer && isAdmin && (
          <Button size="sm" variant="secondary" className="cursor-pointer" onClick={endLive}>
            Stop
          </Button>
        )}
        {!streamer && (
          <Button size="sm" className="cursor-pointer" onClick={handleStart}>
            Share
          </Button>
        )}
      </div>
      {streamer && <LiveTiming />}
    </div>
  );
};
