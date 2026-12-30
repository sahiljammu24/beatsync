import { useCanMutate, useGlobalStore } from "@/store/global";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum } from "@beatsync/shared";
import { Moon } from "lucide-react";
import { Button } from "../ui/button";

const CHOICES = [15, 30, 60];

export const SleepTimer = () => {
  const canMutate = useCanMutate();
  const socket = useGlobalStore((state) => state.socket);
  const endsAt = useGlobalStore((state) => state.sleepTimerEndsAt);
  if (!canMutate && !endsAt) return null;

  const set = (minutes: number | null) => {
    if (socket) sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.SET_SLEEP_TIMER, minutes } });
  };

  return (
    <section aria-labelledby="sleep-timer" className="space-y-2 py-3">
      <h2 id="sleep-timer" className="flex items-center gap-2 text-sm font-medium">
        <Moon className="size-4" aria-hidden />
        Sleep timer
      </h2>
      <div className="flex min-h-14 items-center justify-between gap-2 rounded-md bg-neutral-800/20 p-3 text-xs text-neutral-300">
        <p role="status">
          {endsAt
            ? `Music stops at ${new Date(endsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
            : "Stop the music in"}
        </p>
        {canMutate && (
          <div className="flex gap-2">
            {endsAt ? (
              <Button size="sm" variant="secondary" className="cursor-pointer text-xs" onClick={() => set(null)}>
                Turn off
              </Button>
            ) : (
              CHOICES.map((minutes) => (
                <Button
                  key={minutes}
                  size="sm"
                  variant="secondary"
                  className="cursor-pointer px-2.5 text-xs"
                  onClick={() => set(minutes)}
                >
                  {minutes} min
                </Button>
              ))
            )}
          </div>
        )}
      </div>
    </section>
  );
};
