/** Drives YouTube's own player so it follows the room's clock. One player per page. */

interface Player {
  loadVideoById(video: { videoId: string; startSeconds?: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  setPlaybackRate(rate: number): void;
  setVolume(percent: number): void;
  mute(): void;
  unMute(): void;
  destroy(): void;
}

interface YouTubeApi {
  Player: new (
    element: HTMLElement,
    options: {
      width: string;
      height: string;
      playerVars: Record<string, number>;
      events: { onReady: () => void; onError: (event: { data: number }) => void };
    }
  ) => Player;
}

declare global {
  interface Window {
    YT?: YouTubeApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const ENDED = 0;
const PLAYING = 1;
const BUFFERING = 3;

export const STEER_INTERVAL_MS = 100;
const SEEK_ABOVE_S = 0.15;
const STUCK_MS = 4000;

export interface VideoGoal {
  videoId: string;
  /** Where the song should be right now, in seconds. Before `offset` until the scheduled start */
  position: number;
  /** Where in the song this run starts */
  offset: number;
  /** Changes whenever playback is rescheduled */
  run: number;
  /** 0 to 1 */
  volume: number;
}

let api: Promise<YouTubeApi> | null = null;
let player: Player | null = null;
let failure: string | null = null;
let loadedId = "";
let preparingId = "";
let healthyAt = 0;

let run = NaN;
let parked = false;
let correcting = true;
let rate = 1;
let volume = -1;
let seekLead = 0.1;
let quietUntil = 0;

const loadApi = () =>
  (api ??= new Promise<YouTubeApi>((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      api = null; // so the next mount tries again
      reject(new Error("Couldn't reach YouTube"));
    };
    document.head.append(script);
  }));

export const mountVideoPlayer = (host: HTMLElement) => {
  let mine: Player | null = null;
  let unmounted = false;
  healthyAt = performance.now();

  loadApi().then(
    (YT) => {
      if (unmounted) return;
      const element = document.createElement("div"); // YouTube replaces it, so React must not own it
      host.append(element);
      mine = new YT.Player(element, {
        width: "100%",
        height: "100%",
        playerVars: { playsinline: 1, controls: 0, disablekb: 1, rel: 0 },
        events: {
          onReady: () => {
            if (!unmounted) player = mine;
          },
          onError: ({ data }) => {
            failure =
              data === 101 || data === 150
                ? "its owner only allows it on YouTube"
                : "YouTube can't play it on this device";
          },
        },
      });
    },
    (error: Error) => {
      failure = error.message;
    }
  );

  return () => {
    unmounted = true;
    mine?.destroy();
    host.replaceChildren();
    if (player === mine) player = null;
    loadedId = "";
  };
};

export const isVideoLoaded = (videoId: string) => player !== null && loadedId === videoId;

/** Loads a song silently and holds it at the start, ready to go. Gives its length, or null if another song took over. */
export const prepareVideo = async (videoId: string): Promise<number | null> => {
  preparingId = videoId;
  failure = null;
  healthyAt = performance.now();
  let loadedIn: Player | null = null;

  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    if (preparingId !== videoId) return null;
    if (failure) {
      preparingId = "";
      throw new Error(failure);
    }
    if (!player) continue;
    if (loadedIn !== player) {
      loadedIn = player;
      loadedId = videoId;
      volume = -1;
      player.mute();
      player.loadVideoById({ videoId });
      continue;
    }
    const duration = player.getDuration();
    if (player.getPlayerState() !== PLAYING || !duration) continue;

    player.pauseVideo();
    player.seekTo(0, true);
    preparingId = "";
    run = NaN;
    return duration;
  }
};

export const cancelVideo = () => {
  preparingId = "";
};

/** Playback speed that closes a gap, given in seconds behind. YouTube only offers steps of 0.05. */
export const catchUpRate = (behind: number, wasCorrecting: boolean) => {
  const gap = Math.abs(behind);
  // Start late and stop early, so clock jitter doesn't make the speed flap
  if (gap < (wasCorrecting ? 0.005 : 0.02)) return 1;
  return 1 + Math.sign(behind) * (gap > 0.06 ? 0.1 : 0.05);
};

const setRate = (target: Player, next: number) => {
  if (next === rate) return;
  rate = next;
  target.setPlaybackRate(next);
};

/** Call every STEER_INTERVAL_MS. Null means the room isn't playing a YouTube song. */
export const steerVideo = (goal: VideoGoal | null) => {
  if (!player || preparingId) return;
  const video = player;
  const now = performance.now();
  const state = video.getPlayerState();

  if (!goal) {
    healthyAt = now;
    run = NaN;
    if (state === PLAYING || state === BUFFERING) video.pauseVideo();
    return;
  }

  const nextVolume = Math.round(goal.volume * 100);
  if (nextVolume !== volume) {
    volume = nextVolume;
    video.unMute();
    video.setVolume(nextVolume);
  }

  if (loadedId !== goal.videoId) {
    loadedId = goal.videoId;
    run = goal.run;
    parked = false;
    quietUntil = now + 1000;
    video.loadVideoById({ videoId: goal.videoId, startSeconds: Math.max(goal.position, goal.offset) });
    return;
  }

  const startsIn = goal.offset - goal.position;
  if (goal.run !== run) {
    run = goal.run;
    correcting = true;
    seekLead = 0.1;
    quietUntil = 0;
    parked = startsIn > SEEK_ABOVE_S;
    setRate(video, 1);
    if (parked) {
      video.pauseVideo();
      video.seekTo(goal.offset, true);
    }
  }

  if (parked) {
    healthyAt = now;
    if (startsIn * 1000 > STEER_INTERVAL_MS) return;
    parked = false;
    quietUntil = now + startsIn * 1000 + 150;
    const scheduledRun = run;
    setTimeout(
      () => {
        if (run === scheduledRun) video.playVideo();
      },
      Math.max(0, startsIn * 1000)
    );
    return;
  }

  if (state === PLAYING) healthyAt = now;
  if (state === ENDED || now < quietUntil) return;
  if (state !== PLAYING) {
    if (state !== BUFFERING) {
      video.playVideo();
      quietUntil = now + 1000;
    }
    return;
  }

  const behind = goal.position - video.getCurrentTime();
  if (Math.abs(behind) > SEEK_ABOVE_S) {
    setRate(video, 1);
    video.seekTo(goal.position + seekLead, true);
    // Still behind next time means loading took longer than allowed for
    seekLead = Math.min(3, Math.max(0, seekLead + Math.min(behind, 1)));
    correcting = true;
    quietUntil = now + 700;
    return;
  }
  const next = catchUpRate(behind, correcting);
  correcting = next !== 1;
  setRate(video, next);
};

/** True when the browser is probably waiting for a tap before it lets the video play. */
export const isVideoStuck = () => performance.now() - healthyAt > STUCK_MS;
