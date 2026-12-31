"use client";

import { audioContextManager } from "@/lib/audioContextManager";
import { cn } from "@/lib/utils";
import { useGlobalStore } from "@/store/global";
import { TimingControl } from "../dashboard/TimingControl";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";

// Above this the reported delay isn't corrected automatically, see getFilteredOutputLatencyMs
const MAX_CORRECTED_DELAY_MS = 100;

export const SyncStatus = () => {
  const clockOffset = useGlobalStore((state) => state.offsetEstimate);
  const roundTrip = useGlobalStore((state) => state.roundTripEstimate);
  const isAdjusted = useGlobalStore((state) => state.nudgeOffsetMs !== 0);
  const speakerDelayMs = (audioContextManager.getContext().outputLatency ?? 0) * 1000;
  const playsLate = speakerDelayMs > MAX_CORRECTED_DELAY_MS && !isAdjusted;

  return (
    <Popover>
      <PopoverTrigger className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs text-neutral-300 outline-none transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-neutral-400 data-[state=open]:bg-white/10">
        <span className={cn("size-2 shrink-0 rounded-full", playsLate ? "bg-red-300" : "bg-primary-400")} aria-hidden />
        {/* Narrow phones only have room for the dot */}
        {playsLate ? "Plays late" : <span className="max-[389px]:sr-only">In sync</span>}
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-80 space-y-4 bg-neutral-900">
        <p className={cn("text-xs leading-relaxed", playsLate ? "text-red-300" : "text-neutral-400")}>
          {playsLate
            ? `This device's speaker adds about ${Math.round(speakerDelayMs)}ms, which is common with Bluetooth. Press Earlier until it matches the others.`
            : "This device's clock matches the room. If it still sounds off, adjust it here."}
        </p>
        <TimingControl />
        <dl className="grid grid-cols-3 gap-2 border-t border-neutral-800 pt-3 text-xs">
          {[
            ["Clock gap", `${clockOffset.toFixed(1)}ms`],
            ["Network", `${roundTrip.toFixed(1)}ms`],
            ["Speaker", `${speakerDelayMs.toFixed(0)}ms`],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-neutral-400">{label}</dt>
              <dd className="tabular-nums text-neutral-200">{value}</dd>
            </div>
          ))}
        </dl>
      </PopoverContent>
    </Popover>
  );
};
