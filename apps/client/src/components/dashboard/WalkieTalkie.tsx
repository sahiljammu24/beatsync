"use client";

import { IS_DEMO_MODE } from "@/lib/demo";
import { cn } from "@/lib/utils";
import { canTalk, pressTalk, releaseTalk, stopTalking, turnWalkieTalkie } from "@/lib/walkieTalkie";
import { useGlobalStore } from "@/store/global";
import { useWalkieTalkieStore } from "@/store/walkieTalkie";
import { Mic } from "lucide-react";
import { useEffect, type KeyboardEvent } from "react";
import { Switch } from "../ui/switch";

const useTalker = () =>
  useGlobalStore((state) => state.connectedClients.find((client) => client.clientId === state.talkerId));

const isTalkKey = (event: KeyboardEvent) => event.key === " " || event.key === "Enter";

export const TalkButton = ({ hasLabel }: { hasLabel?: boolean }) => {
  const talker = useTalker();
  const isOn = useWalkieTalkieStore((state) => state.isOn);
  const isMe = useGlobalStore((state) => !!state.talkerId && state.talkerId === state.currentUser?.clientId);

  useEffect(() => {
    const stopWhenHidden = () => document.hidden && stopTalking();
    window.addEventListener("blur", stopTalking);
    document.addEventListener("visibilitychange", stopWhenHidden);
    return () => {
      window.removeEventListener("blur", stopTalking);
      document.removeEventListener("visibilitychange", stopWhenHidden);
      stopTalking();
    };
  }, []);

  if (IS_DEMO_MODE || !isOn || !canTalk()) return null;

  return (
    <button
      type="button"
      aria-label="Talk to everyone"
      title={isMe ? "Tap to stop talking" : "Tap or hold to talk to everyone"}
      aria-pressed={isMe}
      disabled={!!talker && !isMe}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId); // so sliding off the button doesn't cut you off
        pressTalk();
      }}
      onPointerUp={releaseTalk}
      onPointerCancel={stopTalking}
      onKeyDown={(event) => {
        if (!isTalkKey(event)) return;
        event.preventDefault();
        event.stopPropagation(); // Space also plays and pauses
        if (!event.repeat) pressTalk();
      }}
      onKeyUp={(event) => isTalkKey(event) && releaseTalk()}
      onContextMenu={(event) => event.preventDefault()} // a long press on phones
      className={cn(
        "flex h-9 min-w-9 cursor-pointer touch-none items-center justify-center gap-1.5 rounded-full px-2.5 text-sm outline-none transition-colors select-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-neutral-400 disabled:cursor-default disabled:opacity-50",
        isMe ? "bg-primary-700 text-white" : "text-neutral-300 hover:bg-white/10 hover:text-white"
      )}
    >
      <Mic className="size-4" aria-hidden />
      {hasLabel && <span className="hidden sm:inline">{isMe ? "Talking" : "Talk"}</span>}
    </button>
  );
};

export const WalkieTalkieSwitch = () => {
  const isOn = useWalkieTalkieStore((state) => state.isOn);
  if (IS_DEMO_MODE) return null;
  return (
    <label className="m-3 flex cursor-pointer items-center gap-3 rounded-lg border border-neutral-800 bg-neutral-950/40 p-3 text-sm">
      <Mic className="size-5 shrink-0 text-neutral-400" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-white">Walkie-talkie</span>
        <span className="block text-xs text-neutral-400">
          {isOn ? "Tap or hold the microphone at the top to talk." : "Off. You don't hear voices on this device."}
        </span>
      </span>
      <Switch aria-label="Walkie-talkie" checked={isOn} onCheckedChange={turnWalkieTalkie} />
    </label>
  );
};

export const TalkStatus = () => {
  const isOn = useWalkieTalkieStore((state) => state.isOn);
  const talker = useTalker();
  const isMe = useGlobalStore((state) => !!talker && talker.clientId === state.currentUser?.clientId);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-4">
      {isOn && talker && (
        <p className="flex max-w-full items-center gap-2 rounded-full bg-primary-700 px-4 py-2 text-sm font-medium text-white shadow-lg">
          <Mic className="size-4 shrink-0" aria-hidden />
          <span className="truncate">{isMe ? "You're talking" : `${talker.username} is talking`}</span>
        </p>
      )}
    </div>
  );
};
