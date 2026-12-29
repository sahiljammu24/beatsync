import { cn } from "@/lib/utils";
import { getYouTubeId } from "@beatsync/shared";
import { Music } from "lucide-react";

/** Square cover for a queue link: YouTube's own thumbnail, or a plain tile for uploads. */
export const Artwork = ({ url, className }: { url: string; className?: string }) => {
  const videoId = getYouTubeId(url);
  return (
    <div
      className={cn(
        "flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-neutral-700 text-neutral-300",
        className
      )}
    >
      {videoId ? (
        // eslint-disable-next-line @next/next/no-img-element -- small external thumbnail, nothing to optimize
        <img
          src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
          alt=""
          loading="lazy"
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        <Music className="size-4" aria-hidden />
      )}
    </div>
  );
};
