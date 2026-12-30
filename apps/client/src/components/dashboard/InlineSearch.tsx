"use client";

import { useIsMobile } from "@/hooks/useIsMobile";
import { cn } from "@/lib/utils";
import { GOOGLE_CLIENT_ID } from "@/lib/googleSignIn";
import { useCanMutate, useGlobalStore } from "@/store/global";
import { signOutOfGoogle, useGoogleSignIn, useGoogleStore } from "@/store/google";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, getYouTubeId, getYouTubePlaylistId } from "@beatsync/shared";
import { ArrowDown, LogOut, Search as SearchIcon, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import * as React from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { AudioUploaderMinimal } from "../AudioUploaderMinimal";
import { Button } from "../ui/button";
import { MyPlaylists } from "./MyPlaylists";
import { PlaylistImport } from "./PlaylistImport";
import { SavedQueues } from "./SavedQueues";
import { YouTubeGuide } from "./YouTubeGuide";
import { YouTubeResults } from "./YouTubeResults";

const IS_APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

interface SearchForm {
  query: string;
}

export function InlineSearch() {
  const [showResults, setShowResults] = React.useState(false);
  const [isFocused, setIsFocused] = React.useState(false);
  const [showCheckmark, setShowCheckmark] = React.useState(false);
  const isMobile = useIsMobile();
  const blurTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const canMutate = useCanMutate();
  const isAdmin = useGlobalStore((state) => state.currentUser?.isAdmin);
  const socket = useGlobalStore((state) => state.socket);
  const hasSongs = useGlobalStore((state) => state.audioSources.length > 0); // an empty queue shows its own upload box
  const searchResults = useGlobalStore((state) => state.searchResults);
  const isSearching = useGlobalStore((state) => state.isSearching);
  const { account, login } = useGoogleSignIn();
  const activeStreamJobs = useGlobalStore((state) => state.activeStreamJobs);
  const { register, handleSubmit, setFocus, watch, reset } = useForm<SearchForm>({
    defaultValues: { query: "" },
  });

  // eslint-disable-next-line react-hooks/incompatible-library -- react-hook-form's watch() API is incompatible with React Compiler memoization by design
  const watchedQuery = watch("query");

  // Cleanup timeout on unmount
  React.useEffect(() => {
    const ref = blurTimeoutRef;
    return () => {
      if (ref.current) {
        clearTimeout(ref.current);
      }
    };
  }, []);

  // Add keyboard shortcuts for ⌘K to toggle focus and ESC to dismiss
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // ESC key to dismiss search results
      if (e.key === "Escape") {
        if (showResults) {
          e.preventDefault();
          (document.activeElement as HTMLElement)?.blur();
        }
        return;
      }

      // ⌘K to toggle focus
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();

        if (isFocused) {
          // Blur the currently focused element and hide results
          (document.activeElement as HTMLElement)?.blur();
          setShowResults(false);
        } else {
          // Focus the input using RHF's setFocus
          setFocus("query");
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [setFocus, isFocused, showResults]);

  // Dismiss search results when input becomes empty
  React.useEffect(() => {
    if (!watchedQuery || watchedQuery.trim() === "") {
      setShowResults(false);
    }
  }, [watchedQuery]);

  const onSubmit = (data: SearchForm) => {
    if (!socket) {
      console.error("WebSocket not connected");
      return;
    }

    if (!data.query || !data.query.trim()) return;

    // Read now, since this also runs right after signing in
    const accessToken = useGoogleStore.getState().account?.accessToken;
    const needsGoogle = () => {
      if (GOOGLE_CLIENT_ID) login.mutate(undefined, { onSuccess: (signedIn) => signedIn && onSubmit(data) });
      else toast.error("Searching isn't set up on this website. You can still paste a link to a song.");
    };

    const playlistId = getYouTubePlaylistId(data.query);
    if (playlistId) {
      if (!canMutate) {
        toast.error("Only admins can add playlists. You can ask for one song at a time.");
        return;
      }
      if (!accessToken) return needsGoogle();
      sendWSRequest({
        ws: socket,
        request: { type: ClientActionEnum.enum.ADD_YOUTUBE_PLAYLIST, playlistId, accessToken },
      });
      handleTrackSelection();
      return;
    }
    const videoId = getYouTubeId(data.query);
    if (videoId === "") {
      toast.error("That link isn't a song or a playlist. Copy the link of one on YouTube.");
      return;
    }
    if (videoId) {
      sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.ADD_YOUTUBE_SONG, videoId } });
      handleTrackSelection();
      return;
    }

    if (!accessToken) return needsGoogle();
    console.log("Sending search request", data.query);

    useGlobalStore.setState({ isSearching: true });
    setShowResults(true);

    sendWSRequest({
      ws: socket,
      request: {
        type: ClientActionEnum.enum.SEARCH_MUSIC,
        query: data.query,
        accessToken,
      },
    });
  };

  const handleTrackSelection = () => {
    // Show checkmark animation
    setShowCheckmark(true);

    // Dismiss search results immediately and clear input
    setShowResults(false);
    reset(); // Clear the form input

    // Hide checkmark after 2 seconds
    setTimeout(() => {
      setShowCheckmark(false);
    }, 2000);
  };

  const handleFocus = () => {
    setIsFocused(true);
  };

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    // Clear any existing timeout
    if (blurTimeoutRef.current) {
      clearTimeout(blurTimeoutRef.current);
    }

    // Check if the new focus target is within our container
    if (!e.currentTarget.contains(e.relatedTarget)) {
      // On mobile, never dismiss on blur - only through explicit close button
      if (!isMobile) {
        // On desktop, hide immediately
        setShowResults(false);
      }
    }
  };

  const handleCloseResults = () => {
    setShowResults(false);
    // Clear the timeout if it exists
    if (blurTimeoutRef.current) {
      clearTimeout(blurTimeoutRef.current);
    }
  };

  return (
    <div
      className="relative w-full"
      onBlur={handleBlur}
      onFocus={() => {
        // Cancel any pending blur timeout when focus returns
        if (blurTimeoutRef.current) {
          clearTimeout(blurTimeoutRef.current);
        }
      }}
    >
      {/* Search Input */}
      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="relative group">
          <div className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5">
            <AnimatePresence mode="wait">
              {activeStreamJobs > 0 ? (
                <motion.div
                  key="streaming"
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.8 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="flex items-center gap-1.5"
                >
                  <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                    <svg className="w-full h-full" viewBox="0 0 100 100">
                      <motion.circle
                        cx="50"
                        cy="50"
                        r="35"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="8"
                        strokeLinecap="round"
                        className="text-primary-400"
                        strokeDasharray={2 * Math.PI * 35 * 0.25}
                        animate={{
                          rotate: [0, 360],
                        }}
                        transition={{
                          duration: 1.5,
                          repeat: Infinity,
                          ease: "linear",
                        }}
                        style={{
                          transformOrigin: "center",
                        }}
                      />
                    </svg>
                  </div>
                  <span className="text-xs tabular-nums text-primary-400 font-medium">{activeStreamJobs}</span>
                </motion.div>
              ) : showCheckmark ? (
                <motion.div
                  key="checkmark"
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="w-5 h-5 flex items-center justify-center"
                >
                  <ArrowDown className="w-full h-full text-primary-400" />
                </motion.div>
              ) : (
                <motion.div
                  key="search"
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="w-5 h-5 flex items-center justify-center"
                >
                  <SearchIcon className="w-full h-full text-neutral-400 transition-colors duration-200 group-focus-within:text-white/80" />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <input
            {...register("query")}
            type="text"
            enterKeyHint="go"
            aria-label="Search for music"
            placeholder={canMutate ? "Search YouTube, or paste a link" : "Search YouTube to ask for a song"}
            onFocus={handleFocus}
            onBlur={() => setIsFocused(false)}
            className={cn(
              "w-full h-10 pr-10 sm:pr-28 border border-neutral-600/30 rounded-lg text-base sm:text-sm font-normal transition-all duration-200 focus:outline-none truncate",
              activeStreamJobs > 0 ? "pl-14" : "pl-10",
              "bg-white/10 hover:bg-white/15 focus:bg-white/15 focus:ring-2 focus:ring-white/80 text-white placeholder:text-neutral-400"
            )}
          />
          <div className="absolute right-10 top-1/2 transform -translate-y-1/2 pointer-events-none flex items-center justify-center">
            <AnimatePresence mode="wait">
              {showCheckmark ? (
                <motion.div
                  key="checkmark"
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="flex items-center justify-center"
                >
                  <ArrowDown className="w-5 h-5 text-primary-400" />
                </motion.div>
              ) : (
                <motion.div
                  key="shortcut"
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.8, opacity: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="flex items-center justify-center"
                >
                  <kbd className="hidden sm:inline-flex h-6 items-center gap-0.5 rounded border border-neutral-600/50 bg-neutral-700/50 px-2 tabular-nums text-xs font-medium text-neutral-400">
                    {IS_APPLE ? "⌘K" : "Ctrl K"}
                  </kbd>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          <YouTubeGuide />
        </div>
      </form>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-neutral-400">
        {/* On phones the search box already says this */}
        <p className={cn(canMutate && (account || !GOOGLE_CLIENT_ID) && "max-sm:hidden")}>
          {!canMutate
            ? "Your request goes to the chat, where an admin can add it to the queue."
            : account || !GOOGLE_CLIENT_ID
              ? "Song and playlist links work, from YouTube or YouTube Music."
              : "Paste a song link, or sign in to search by name. PlayTogether can only view your YouTube account."}
        </p>
        <div className="flex flex-wrap gap-2 max-sm:gap-1.5">
          {GOOGLE_CLIENT_ID && !account && (
            <Button size="sm" className="cursor-pointer" disabled={login.isPending} onClick={() => login.mutate()}>
              {login.isPending ? "Waiting for Google..." : "Sign in with Google"}
            </Button>
          )}
          {canMutate && hasSongs && <AudioUploaderMinimal isButton />}
          {isAdmin && <MyPlaylists />}
          {canMutate && <PlaylistImport />}
          {(canMutate || hasSongs) && <SavedQueues />}
          {account && (
            <Button
              size="sm"
              variant="ghost"
              className="cursor-pointer"
              title="Sign out of Google"
              onClick={signOutOfGoogle}
            >
              <LogOut className="sm:hidden" aria-hidden />
              <span className="max-sm:sr-only">Sign out of Google</span>
            </Button>
          )}
        </div>
      </div>
      {login.error && !account && (
        <p role="alert" className="mt-2 text-xs text-red-300">
          {login.error.message}
        </p>
      )}

      {/* Search Results Dropdown */}
      <AnimatePresence>
        {showResults && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="absolute top-10 mt-2 w-full bg-neutral-900/95 backdrop-blur-xl border border-neutral-700/50 rounded-2xl shadow-2xl overflow-hidden z-[60]"
          >
            {/* Mobile close button */}
            {isMobile && (
              <div className="sticky top-0 z-10 bg-neutral-900/95 backdrop-blur-xl border-b border-neutral-800/50">
                <button
                  onClick={handleCloseResults}
                  className="w-full px-4 py-3 flex items-center justify-between text-sm text-neutral-400 hover:text-white transition-colors"
                  type="button"
                >
                  <span>Search Results</span>
                  <X className="size-4" />
                </button>
              </div>
            )}

            <div
              className={cn(
                "overflow-y-auto scrollbar-thin scrollbar-thumb-rounded-md scrollbar-thumb-neutral-600/30 scrollbar-track-transparent hover:scrollbar-thumb-neutral-600/50 bg-neutral-900",
                isMobile ? "max-h-[70vh]" : "max-h-[60vh]"
              )}
            >
              {isSearching ? (
                <p role="status" className="p-6 text-center text-sm text-neutral-300">
                  Searching YouTube...
                </p>
              ) : (
                searchResults && <YouTubeResults results={searchResults} onSelect={handleTrackSelection} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
