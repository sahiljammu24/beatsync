"use client";

import { getClientId } from "@/lib/clientId";
import { IS_DEMO_MODE } from "@/lib/demo";
import { cn } from "@/lib/utils";
import { canTalk, setHasHeadphones, setMuted, testMicrophone, toggleMicrophone, turnVoiceCall } from "@/lib/voiceCall";
import { useGlobalStore } from "@/store/global";
import { useVoiceCallStore } from "@/store/voiceCall";
import type { ClientDataType } from "@beatsync/shared";
import { Headphones, Mic, MicOff, Phone, Volume2 } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { DropdownMenuItem } from "../ui/dropdown-menu";
import { Slider } from "../ui/slider";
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
      title={isInCall ? "Turn your microphone off (M)" : "Talk to everyone (M)"}
      aria-pressed={isInCall}
      onClick={toggleMicrophone}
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

const TEST_LABELS = { idle: "Test", recording: "Speak now", playing: "Playing" };

const MicrophoneTest = () => {
  const isInCall = useIsInCall();
  const [step, setStep] = useState<keyof typeof TEST_LABELS>("idle");
  if (!canTalk()) return null;
  const start = async () => {
    setStep("recording");
    await testMicrophone(() => setStep("playing"));
    setStep("idle");
  };
  return (
    <div className="flex items-center gap-3">
      <Mic className="size-5 shrink-0 text-neutral-400" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-white">Test your microphone</span>
        <span className="block text-xs text-neutral-400">
          {isInCall ? "Leave the call first." : "Speak for 4 seconds, then hear how you sound to others."}
        </span>
      </span>
      <Button size="sm" variant="secondary" disabled={isInCall || step !== "idle"} onClick={start} aria-live="polite">
        {TEST_LABELS[step]}
      </Button>
    </div>
  );
};

export const VoiceCallSettings = () => {
  const { isOn, volume, hasHeadphones } = useVoiceCallStore();
  if (IS_DEMO_MODE) return null;
  return (
    <section
      aria-label="Voice call settings"
      className="m-3 space-y-4 rounded-lg border border-neutral-800 bg-neutral-950/40 p-3 text-sm"
    >
      <label className="flex cursor-pointer items-center gap-3">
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
      {isOn && (
        <>
          <label className="flex cursor-pointer items-center gap-3">
            <Headphones className="size-5 shrink-0 text-neutral-400" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block font-medium text-white">I use headphones</span>
              <span className="block text-xs text-neutral-400">
                Better music sound while you talk. With speakers, keep this off or others hear an echo.
              </span>
            </span>
            <Switch aria-label="I use headphones" checked={hasHeadphones} onCheckedChange={setHasHeadphones} />
          </label>
          <MicrophoneTest />
          <div className="flex items-center gap-3">
            <Volume2 className="size-5 shrink-0 text-neutral-400" aria-hidden />
            <span className="shrink-0 font-medium text-white">Voices</span>
            <Slider
              aria-label="Volume of voices on this device"
              value={[volume * 100]}
              max={300}
              step={5}
              onValueChange={([value]) => useVoiceCallStore.setState({ volume: value / 100 })}
            />
            <span className="w-10 shrink-0 text-right text-xs text-neutral-400">{Math.round(volume * 100)}%</span>
          </div>
        </>
      )}
    </section>
  );
};

const useCallState = ({ clientId, isAdmin }: ClientDataType) => ({
  isInCall: useGlobalStore((state) => state.callers.some((caller) => caller.clientId === clientId)),
  isMuted: useGlobalStore((state) => !isAdmin && state.mutedIds.includes(clientId)),
});

/** Next to a name in the people list: microphone on, or muted by an admin. */
export const MicSign = ({ client }: { client: ClientDataType }) => {
  const { isInCall, isMuted } = useCallState(client);
  const isSpeaking = useGlobalStore((state) => state.speakingIds.includes(client.clientId));
  if (isMuted) return <MicOff role="img" aria-label="Muted" className="size-4 shrink-0 text-neutral-500" />;
  if (!isInCall) return null;
  return (
    <Mic
      role="img"
      aria-label="Microphone on"
      className={cn("size-4 shrink-0 transition-colors", isSpeaking ? "text-primary-400" : "text-neutral-500")}
    />
  );
};

export const MuteMenuItem = ({ client }: { client: ClientDataType }) => {
  const { isInCall, isMuted } = useCallState(client);
  if (client.isAdmin && !isInCall) return null; // another admin can turn their microphone on again
  return (
    <DropdownMenuItem onClick={() => setMuted(client.clientId, !isMuted)} className="text-xs">
      {isMuted ? <Mic className="mr-2 size-3" /> : <MicOff className="mr-2 size-3" />}
      {isMuted ? "Unmute" : client.isAdmin ? "Turn off microphone" : "Mute"}
    </DropdownMenuItem>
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
          onClick={toggleMicrophone}
        >
          {isInCall ? "Leave" : "Join"}
        </Button>
      )}
    </section>
  );
};
