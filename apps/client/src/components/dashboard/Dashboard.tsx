import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useFullScreen } from "@/hooks/useFullScreen";
import { cn } from "@/lib/utils";
import { useUnreadChat } from "@/store/chat";
import { useGlobalStore, useLiveStreamer } from "@/store/global";
import { getYouTubeId } from "@beatsync/shared";
import { ListMusic, MessageCircle, SlidersHorizontal, Users } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { Artwork } from "../Artwork";
import { TopBar } from "../room/TopBar";
import { SyncProgress } from "../ui/SyncProgress";
import { BeatFlash } from "./BeatFlash";
import { Bottom } from "./Bottom";
import { Left } from "./Left";
import { Lyrics, useLyrics } from "./Lyrics";
import { Main } from "./Main";
import { FloatingReactions } from "./Reactions";
import { Right, UnreadDot } from "./Right";
import { Chat } from "./right/Chat";
import { SpatialAudio } from "./right/SpatialAudio";
import { CallBar } from "./VoiceCall";
import { YouTubePlayer } from "./YouTubePlayer";

interface DashboardProps {
  roomId: string;
}

const MOBILE_TABS = [
  { value: "music", label: "Music", Icon: ListMusic },
  { value: "room", label: "Room", Icon: Users },
  { value: "sound", label: "Sound", Icon: SlidersHorizontal },
  { value: "chat", label: "Chat", Icon: MessageCircle },
];

export const Dashboard = ({ roomId }: DashboardProps) => {
  const isSynced = useGlobalStore((state) => state.isSynced);
  const isLoadingAudio = useGlobalStore((state) => state.isInitingSystem);
  const hasUserStartedSystem = useGlobalStore((state) => state.hasUserStartedSystem);
  const [mobileTab, setMobileTab] = useState("music");
  // Kept here, since everything below is rebuilt after a lost connection
  const [hasTip, setHasTip] = useState(true);
  const closeTip = hasTip ? () => setHasTip(false) : undefined;

  const hasYouTubeSongs = useGlobalStore((state) => state.audioSources.some((it) => getYouTubeId(it.source.url)));
  const selectedAudioUrl = useGlobalStore((state) => state.selectedAudioUrl);
  const isYouTubeSelected = !!getYouTubeId(selectedAudioUrl);

  const [isVideoMinimized, setIsVideoMinimized] = useState(false);
  const [wantsVideoHidden, setWantsVideoHidden] = useState(false);
  const videoArea = useRef<HTMLDivElement>(null);

  const isReady = isSynced && !isLoadingAudio;
  const fullScreen = useFullScreen();
  const isFullScreen = fullScreen.isOn && isReady;
  const isVideoHidden = wantsVideoHidden && !isFullScreen;
  // So the last songs can be scrolled out from under the small video
  const videoSpace = isYouTubeSelected && isVideoMinimized && !isVideoHidden && "*:pb-[320px]";
  const hasUnreadChat = useUnreadChat(mobileTab === "chat" && !isFullScreen);

  const isLive = !!useLiveStreamer();
  const [hasLyricsOpen, setHasLyricsOpen] = useState(true);
  const { lyrics, message } = useLyrics(isFullScreen && hasLyricsOpen && !isLive);

  return (
    <div className="w-full h-dvh flex flex-col text-white bg-neutral-950">
      <BeatFlash />
      <FloatingReactions />
      {!isFullScreen && <TopBar roomId={roomId} />}
      {isReady && <CallBar />}

      {/* Show SyncProgress during reconnection (when user has already started but lost sync) */}
      {!isSynced && hasUserStartedSystem && !isLoadingAudio && <SyncProgress />}

      {isReady && (
        <motion.div
          className="flex flex-1 flex-col overflow-hidden min-h-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
        >
          <Tabs value={mobileTab} onValueChange={setMobileTab} className="min-h-0 flex-1 gap-0">
            <div ref={videoArea} className={cn("relative flex min-h-0 flex-1 flex-col", lyrics && "lg:flex-row")}>
              {/* Above the panel on phones, under the left column on desktop */}
              {hasYouTubeSongs && (
                <YouTubePlayer
                  isFullScreen={isFullScreen}
                  hasLyrics={!!lyrics}
                  isMinimized={isVideoMinimized}
                  onToggleSize={() => setIsVideoMinimized(!isVideoMinimized)}
                  isHidden={isVideoHidden}
                  onToggleHidden={() => setWantsVideoHidden(!wantsVideoHidden)}
                  area={videoArea}
                />
              )}
              {isFullScreen && !isYouTubeSelected && (
                <div
                  className={cn(
                    "flex min-h-0 flex-1 items-center justify-center p-6",
                    lyrics && "max-lg:flex-none max-lg:p-4"
                  )}
                >
                  <Artwork
                    url={selectedAudioUrl}
                    className={cn(
                      "size-[min(24rem,80vw,50dvh)] rounded-2xl [&_svg]:size-1/3",
                      lyrics && "max-lg:size-[min(10rem,20dvh)]"
                    )}
                  />
                </div>
              )}
              {lyrics && <Lyrics key={selectedAudioUrl} lyrics={lyrics} />}
              {message && !lyrics && (
                <p role="status" className="shrink-0 px-4 py-2 text-center text-xs text-neutral-400">
                  {message}
                </p>
              )}

              {/* Hidden rather than removed in full screen, so searches and drafts stay */}
              <div className={isFullScreen ? "hidden" : "contents"}>
                {/* Desktop: everything side by side */}
                <div className="hidden lg:flex lg:flex-1 lg:overflow-hidden min-h-0">
                  <Left
                    className={cn(
                      "flex",
                      isYouTubeSelected &&
                        (isVideoHidden ? "mb-[48px]" : isVideoMinimized ? "lg:pb-[260px]" : "mb-[256px]")
                    )}
                  />
                  <Main onCloseTip={closeTip} />
                  <Right />
                </div>

                {/* Phone: one panel at a time, picked from the bar under the player */}
                <TabsContent value="music" className={cn("min-h-0 overflow-y-auto lg:hidden", videoSpace)}>
                  <Main onCloseTip={closeTip} />
                </TabsContent>
                <TabsContent value="room" className={cn("min-h-0 overflow-y-auto lg:hidden", videoSpace)}>
                  <Left className="flex min-h-full" />
                </TabsContent>
                <TabsContent value="sound" className={cn("min-h-0 overflow-y-auto pt-3 lg:hidden", videoSpace)}>
                  <SpatialAudio />
                </TabsContent>
                <TabsContent value="chat" className="min-h-0 overflow-hidden lg:hidden">
                  <Chat />
                </TabsContent>
              </div>
            </div>

            <Bottom
              isFullScreen={isFullScreen}
              onToggleFullScreen={fullScreen.toggle}
              hasLyricsOpen={hasLyricsOpen}
              onToggleLyrics={() => setHasLyricsOpen(!hasLyricsOpen)}
            >
              <TabsList
                className={cn(
                  "mt-1 -mb-2 grid h-12 w-full grid-cols-4 bg-transparent p-0 lg:hidden",
                  isFullScreen && "hidden"
                )}
              >
                {MOBILE_TABS.map(({ value, label, Icon }) => (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="relative h-full flex-col gap-1 border-none text-xs text-neutral-400 data-[state=active]:text-white data-[state=active]:shadow-none dark:data-[state=active]:bg-white/10"
                  >
                    <Icon className="size-5" />
                    {label}
                    {value === "chat" && hasUnreadChat && <UnreadDot />}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Bottom>
          </Tabs>
        </motion.div>
      )}
    </div>
  );
};
