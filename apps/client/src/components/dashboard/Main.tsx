import { cn } from "@/lib/utils";
import { motion } from "motion/react";
import { Queue } from "../Queue";
import { InlineSearch } from "./InlineSearch";
import { Suggestions } from "./Suggestions";
import { YouTubeTip } from "./YouTubeGuide";

interface MainProps {
  /** Left out once the tip has been closed. */
  onCloseTip?: () => void;
}

export const Main = ({ onCloseTip }: MainProps) => {
  return (
    <motion.div
      className={cn(
        "w-full lg:flex-1 overflow-y-auto bg-neutral-950 h-full",
        "scrollbar-thin scrollbar-thumb-rounded-md scrollbar-thumb-muted-foreground/10 scrollbar-track-transparent hover:scrollbar-thumb-muted-foreground/20"
      )}
    >
      <motion.div className="mx-auto max-w-4xl p-4 lg:px-6">
        <div className="mb-4 sm:mb-6">
          <InlineSearch />
        </div>
        {onCloseTip && <YouTubeTip onClose={onCloseTip} />}
        <Suggestions />
        <Queue className="mb-8" />
      </motion.div>
    </motion.div>
  );
};
