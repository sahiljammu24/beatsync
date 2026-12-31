"use client";

import { getClientId } from "@/lib/clientId";
import { IS_DEMO_MODE } from "@/lib/demo";
import { cn } from "@/lib/utils";
import { canTalk, joinCall, leaveCall, turnVoiceCall } from "@/lib/voiceCall";
import { useGlobalStore } from "@/store/global";
import { useVoiceCallStore } from "@/store/voiceCall";
import { Mic, Phone } from "lucide-react";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";

const useIsInCall = () => useGlobalStore((state) => state.callers.some(({ clientId }) => clientId === getClientId()));

export const TalkButton = ({ hasLabel }: { hasLabel?: boolean }) => {
  const isOn = useVoiceCallStore((state) => state.isOn);
  const isInCall = useIsInCall();
  if (IS_DEMO_MODE || !isOn || !canTalk()) return null;

  return (
    <button
      type="button"
      aria-label="Your microphone"
      title={isInCall ? "Turn your microphone off" : "Talk to everyone"}
      aria-pressed={isInCall}
      onClick={isInCall ? leaveCall : joinCall}
      className={cn(
        "flex h-9 min-w-9 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-neutral-400",
        isInCall ? "bg-primary-700 text-white" : "text-neutral-300 hover:bg-white/10 hover:text-white"
      )}
    >
      <Mic className="size-4" aria-hidden />
      {hasLabel && <span className="hidden sm:inline">{isInCall ? "Mic on" : "Talk"}</span>}
    </button>
  );
};

export const VoiceCallSwitch = () => {
  const isOn = useVoiceCallStore((state) => state.isOn);
  if (IS_DEMO_MODE) return null;
  return (
    <label className="m-3 flex cursor-pointer items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-950/40 p-3 text-sm">
      <Phone className="size-5 shrink-0 text-neutral-400" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-white">Voice call</span>
        <span className="block text-xs text-neutral-400">
          {isOn
            ? "Tap the microphone at the top to talk. Everyone can talk at once."
            : "Off. You don't hear voices on this device."}
        </span>
      </span>
      <Switch aria-label="Voice call" checked={isOn} onCheckedChange={turnVoiceCall} />
    </label>
  );
};

/** Who has their microphone on. The names of people speaking right now light up. */
export const CallBar = () => {
  const isOn = useVoiceCallStore((state) => state.isOn);
  const callers = useGlobalStore((state) => state.callers);
  const people = useGlobalStore((state) => state.connectedClients);
  const speakingIds = useGlobalStore((state) => state.speakingIds);
  const isInCall = useIsInCall();
  const names = people.filter((person) => callers.some(({ clientId }) => clientId === person.clientId));
  if (!isOn || names.length === 0) return null;

  return (
    <section
      aria-label="Voice call"
      className="flex shrink-0 items-center gap-3 border-b border-neutral-800 bg-neutral-900 px-3 py-2 text-sm sm:px-4"
    >
      <Phone className="size-4 shrink-0 text-primary-400" aria-hidden />
      <ul aria-label="On the call" className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto">
        {names.map(({ clientId, username }) => (
          <li
            key={clientId}
            className={cn(
              "max-w-40 shrink-0 truncate rounded-full px-2.5 py-1 transition-colors",
              speakingIds.includes(clientId) ? "bg-primary-700 text-white" : "bg-white/5 text-neutral-300"
            )}
          >
            {clientId === getClientId() ? "You" : username}
          </li>
        ))}
      </ul>
      {(isInCall || canTalk()) && (
        <Button
          size="sm"
          variant={isInCall ? "secondary" : "default"}
          className="shrink-0 cursor-pointer"
          onClick={isInCall ? leaveCall : joinCall}
        >
          {isInCall ? "Leave" : "Join"}
        </Button>
      )}
    </section>
  );
};
