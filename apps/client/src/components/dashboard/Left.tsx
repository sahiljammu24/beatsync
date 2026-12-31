"use client";

import { cn } from "@/lib/utils";
import { motion } from "motion/react";
import { AudioUploaderMinimal } from "../AudioUploaderMinimal";
import { Separator } from "../ui/separator";
import { ConnectedUsersList } from "./ConnectedUsersList";
import { GlobalVolumeControl } from "./GlobalVolumeControl";
import { LiveAudio } from "./LiveAudio";
import { PlaybackPermissions } from "./PlaybackPermissions";
import { WalkieTalkieSwitch } from "./WalkieTalkie";

interface LeftProps {
  className?: string;
}

export const Left = ({ className }: LeftProps) => {
  return (
    <motion.div
      className={cn(
        "w-full lg:w-80 lg:flex-shrink-0 border-r border-neutral-800 bg-neutral-900 flex flex-col pb-4 lg:pb-0 text-sm space-y-1 overflow-y-auto flex-shrink-0 scrollbar-thin scrollbar-thumb-rounded-md scrollbar-thumb-muted-foreground/10 scrollbar-track-transparent hover:scrollbar-thumb-muted-foreground/20",
        className
      )}
    >
      <PlaybackPermissions />

      <Separator className="bg-neutral-800/50" />

      <div className="block lg:hidden">
        <GlobalVolumeControl isMobile />
        <Separator className="bg-neutral-800/50" />
      </div>

      <LiveAudio />
      <WalkieTalkieSwitch />

      <ConnectedUsersList />

      <div className="mt-auto space-y-3 p-3">
        <p className="px-1 text-xs text-neutral-400">{"Use this device's own speakers. Bluetooth adds delay."}</p>

        {/* On mobile the uploader sits under the search box */}
        <div className="hidden lg:block">
          <AudioUploaderMinimal />
        </div>
      </div>
    </motion.div>
  );
};
