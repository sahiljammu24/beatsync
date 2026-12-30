import { cn } from "@/lib/utils";
import { sendReaction, useReactionStore } from "@/store/reactions";
import { REACTIONS } from "@beatsync/shared";

const NAMES = { "❤️": "heart", "🔥": "fire", "😂": "laugh", "👏": "clap", "🎉": "party" };

export const ReactionBar = ({ className }: { className?: string }) => (
  <div role="group" aria-label="React on everyone's screen" className={cn("flex gap-1", className)}>
    {REACTIONS.map((emoji) => (
      <button
        key={emoji}
        type="button"
        aria-label={`Send a ${NAMES[emoji]}`}
        title="Show on everyone's screen"
        onClick={() => sendReaction(emoji)}
        className="flex size-10 cursor-pointer items-center justify-center rounded-full text-xl outline-none transition-transform hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-neutral-400 active:scale-125"
      >
        {emoji}
      </button>
    ))}
  </div>
);

/** Decoration over the whole room, so it never takes a tap and isn't read aloud. */
export const FloatingReactions = () => {
  const reactions = useReactionStore((state) => state.reactions);
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {reactions.map(({ id, emoji, username, left }) => (
        <div
          key={id}
          style={{ left: `${left}%` }}
          className="absolute bottom-32 flex animate-float-up flex-col items-center motion-reduce:animate-fade-away"
        >
          <span className="text-4xl">{emoji}</span>
          <span className="mt-1 max-w-24 truncate rounded-full bg-neutral-950/70 px-2 text-xs text-white">
            {username}
          </span>
        </div>
      ))}
    </div>
  );
};
