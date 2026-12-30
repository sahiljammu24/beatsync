import { GOOGLE_CLIENT_ID } from "@/lib/googleSignIn";
import { useCanMutate, useGlobalStore } from "@/store/global";
import { CircleHelp, Lightbulb, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "../ui/dialog";
import { MyPlaylists } from "./MyPlaylists";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

const APPS = [
  { name: "YouTube Music", steps: ["Find a song and press its three dots ⋮", "Choose Share, then Copy link."] },
  { name: "YouTube", steps: ["Open a song.", "Press Share, then Copy link."] },
];

/** How to get a song from YouTube Music or YouTube into the queue. The link comes first, since it needs no sign-in. */
export const YouTubeSteps = ({ onPlaylistAdded }: { onPlaylistAdded?: () => void }) => {
  const canMutate = useCanMutate();
  const isAdmin = useGlobalStore((state) => state.currentUser?.isAdmin);

  const paste = canMutate
    ? "Paste the link in the search box here and press Enter or Go."
    : "Paste the link in the search box here and press Enter or Go. An admin sees your request in the chat.";

  return (
    <div className="space-y-4 text-left text-sm text-neutral-300">
      <Tabs defaultValue={APPS[0].name} className="gap-4">
        <TabsList className="w-full" aria-label="Where the song is">
          {APPS.map(({ name }) => (
            <TabsTrigger key={name} value={name} className="cursor-pointer">
              {name}
            </TabsTrigger>
          ))}
        </TabsList>
        {APPS.map(({ name, steps }) => (
          <TabsContent key={name} value={name}>
            <ol className="space-y-3">
              {[...steps, paste].map((step, i) => (
                <li key={step} className="flex gap-3">
                  <span
                    aria-hidden
                    className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
                  >
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{step}</span>
                </li>
              ))}
            </ol>
          </TabsContent>
        ))}
      </Tabs>
      {GOOGLE_CLIENT_ID && (
        <ul className="space-y-2 border-t border-neutral-800 pt-3 text-xs text-neutral-400">
          <li>
            <span className="font-medium text-neutral-200">No link?</span> Sign in with Google, then type the
            song&apos;s name in the search box.
          </li>
          {canMutate && (
            <li>
              <span className="font-medium text-neutral-200">Whole playlist?</span> Sign in with Google, then copy and
              paste its link the same way{isAdmin && ", or pick one of yours"}.
            </li>
          )}
        </ul>
      )}
      {GOOGLE_CLIENT_ID && isAdmin && <MyPlaylists isInGuide onAdded={onPlaylistAdded} />}
    </div>
  );
};

const GuideDialog = ({ trigger }: { trigger: ReactNode }) => {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger}
      <DialogContent className="max-h-[85dvh] overflow-y-auto border border-neutral-800 bg-neutral-900">
        <DialogHeader>
          <DialogTitle className="text-base font-medium">How to add songs</DialogTitle>
          <DialogDescription className="text-left text-neutral-400">Copying a link needs no sign-in.</DialogDescription>
        </DialogHeader>
        <YouTubeSteps onPlaylistAdded={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
};

/** The ? in the search box. */
export const YouTubeGuide = () => (
  <GuideDialog
    trigger={
      <DialogTrigger
        type="button"
        aria-label="How to add songs from YouTube Music or YouTube"
        title="How to add songs from YouTube Music or YouTube"
        className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-lg text-neutral-400 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-neutral-400"
      >
        <CircleHelp className="size-4.5" aria-hidden />
      </DialogTrigger>
    }
  />
);

/** A reminder above the queue. Left out when the empty queue already shows the steps. */
export const YouTubeTip = ({ onClose }: { onClose: () => void }) => {
  const canMutate = useCanMutate();
  const isEmpty = useGlobalStore((state) => state.audioSources.length === 0);
  if (canMutate && isEmpty) return null;

  return (
    <div className="mb-4 flex items-center rounded-lg border border-neutral-800 bg-neutral-900/60 text-sm sm:mb-6">
      <GuideDialog
        trigger={
          <DialogTrigger
            type="button"
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg p-3 text-left font-medium text-neutral-200 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-neutral-400"
          >
            <Lightbulb className="size-5 shrink-0 text-primary-400" aria-hidden />
            How to add songs from YouTube Music
          </DialogTrigger>
        }
      />
      <button
        type="button"
        aria-label="Close tip"
        title="Close tip"
        onClick={onClose}
        className="cursor-pointer rounded-lg p-3 text-neutral-400 outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-neutral-400"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
};
