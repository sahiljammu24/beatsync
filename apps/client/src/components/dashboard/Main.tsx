import { cn } from "@/lib/utils";
import { motion } from "motion/react";
import { Queue } from "../Queue";
import { InlineSearch } from "./InlineSearch";
import { LiveAudio } from "./LiveAudio";

export const Main = () => {
  return (
    <motion.div
      className={cn(
        "w-full lg:flex-1 overflow-y-auto bg-neutral-950 h-full",
        "scrollbar-thin scrollbar-thumb-rounded-md scrollbar-thumb-muted-foreground/10 scrollbar-track-transparent hover:scrollbar-thumb-muted-foreground/20"
      )}
    >
      <motion.div className="mx-auto max-w-4xl p-4 lg:px-6">
        {/* <h1 className="text-xl font-semibold mb-8">BeatSync</h1> */}
        <div className="mb-6">
          <InlineSearch />
        </div>
        <LiveAudio />
        <Queue className="mb-8" />
      </motion.div>
    </motion.div>
  );
};
