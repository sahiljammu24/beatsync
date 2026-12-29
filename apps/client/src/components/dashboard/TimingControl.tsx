"use client";

import { useGlobalStore } from "@/store/global";
import { useState } from "react";
import { Button } from "../ui/button";
import { MetronomeButton } from "./Metronome";

const STEP_OPTIONS = [10, 50, 100] as const;

export const TimingControl = () => {
  const nudge = useGlobalStore((state) => state.nudge);
  const nudgeOffsetMs = useGlobalStore((state) => state.nudgeOffsetMs);
  const [step, setStep] = useState<number>(10);

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-white">This device&apos;s timing</h3>
        <span className="text-xs tabular-nums text-neutral-300" aria-live="polite">
          {nudgeOffsetMs === 0
            ? "Not adjusted"
            : `${Math.abs(nudgeOffsetMs)}ms ${nudgeOffsetMs > 0 ? "earlier" : "later"}`}
        </span>
      </div>

      <div className="flex gap-2">
        <Button variant="secondary" className="h-11 flex-1" onClick={() => nudge({ amountMs: step })}>
          Earlier
        </Button>
        <Button variant="secondary" className="h-11 flex-1" onClick={() => nudge({ amountMs: -step })}>
          Later
        </Button>
      </div>

      <div className="flex items-center gap-1 text-xs text-neutral-400">
        <span className="mr-1">Step</span>
        {STEP_OPTIONS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === step}
            onClick={() => setStep(option)}
            className="cursor-pointer rounded-full px-2.5 py-1.5 tabular-nums hover:text-white aria-pressed:bg-neutral-700 aria-pressed:text-white"
          >
            {option}ms
          </button>
        ))}
        {nudgeOffsetMs !== 0 && (
          <button
            type="button"
            className="ml-auto cursor-pointer px-1 py-1.5 text-neutral-300 underline underline-offset-2 hover:text-white"
            onClick={() => nudge({ amountMs: -nudgeOffsetMs })}
          >
            Reset
          </button>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-neutral-800 pt-3">
        <p className="flex-1 text-xs text-neutral-400">Plays a click on every device, so you can match them by ear.</p>
        <MetronomeButton />
      </div>
    </div>
  );
};
