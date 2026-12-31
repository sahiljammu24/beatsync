"use client";
import { useGlobalStore } from "@/store/global";
import { Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { RoomQRCode } from "../dashboard/CopyRoom";
import { TalkButton } from "../dashboard/WalkieTalkie";
import { ThemeToggle } from "../ThemeToggle";
import { SyncProgress } from "../ui/SyncProgress";
import { SyncStatus } from "./SyncStatus";

interface TopBarProps {
  roomId: string;
}

export const TopBar = ({ roomId }: TopBarProps) => {
  const isLoadingAudio = useGlobalStore((state) => state.isInitingSystem);
  const isSynced = useGlobalStore((state) => state.isSynced);
  const peopleCount = useGlobalStore((state) => state.connectedClients.length);

  if (!isLoadingAudio && isSynced) {
    const people = `${peopleCount} ${peopleCount === 1 ? "person" : "people"}`;
    return (
      <header className="z-50 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-neutral-800 bg-neutral-950 px-3 text-xs text-neutral-300 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-4">
          <Link
            href="/"
            title="Leave this room"
            className="text-base font-bold text-primary-400 hover:text-primary-300"
          >
            PlayTogether
          </Link>
          <h1 className="truncate tabular-nums">
            <span className="hidden sm:inline">Room </span>
            {roomId}
          </h1>
          {/* No room for this on phones, where the Room tab lists everyone */}
          <div className="hidden items-center gap-1 sm:flex">
            <Users className="size-3.5" aria-hidden />
            {people}
          </div>
          <SyncStatus />
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <TalkButton hasLabel />
          <ThemeToggle />
          <RoomQRCode />
        </div>
      </header>
    );
  }

  // Use the existing SyncProgress component for loading/syncing states
  return (
    <AnimatePresence>
      {isLoadingAudio && (
        <motion.div exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
          <SyncProgress />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
