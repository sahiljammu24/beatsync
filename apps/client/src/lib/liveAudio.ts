import { audioContextManager } from "@/lib/audioContextManager";
import { decodeLiveFrame, encodeLiveFrame, loudness, scheduleFrame, type Schedule } from "@/lib/liveFrames";
import { getFilteredOutputLatencyMs, useGlobalStore } from "@/store/global";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, epochNow } from "@beatsync/shared";
import { toast } from "sonner";

// Time for a frame to reach every device before it plays
const LIVE_DELAY_MS = 600;
const SILENCE_WARNING_MS = 5000;
// Skip frames instead of falling further behind when the upload is too slow
const MAX_UNSENT_BYTES = 512 * 1024;

// shortcut: uncompressed sound, about 1.5 Mbit/s per device; switch to Opus for rooms over the internet
const CAPTURE_WORKLET = `
registerProcessor("live-capture", class extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.size = processorOptions.size; // a multiple of 128
    this.left = new Float32Array(this.size);
    this.right = new Float32Array(this.size);
    this.filled = 0;
  }
  process([input]) {
    // No input means silence; keep counting so the timeline stays steady
    const size = input[0]?.length ?? 128;
    if (input[0]) {
      this.left.set(input[0], this.filled);
      this.right.set(input[1] ?? input[0], this.filled);
    } else {
      this.left.fill(0, this.filled, this.filled + size);
      this.right.fill(0, this.filled, this.filled + size);
    }
    this.filled += size;
    if (this.filled >= this.size) {
      this.port.postMessage([this.left, this.right]);
      this.filled = 0;
    }
    return true;
  }
});`;

// Newer capture options that TypeScript doesn't know yet
type TabAudioConstraints = MediaTrackConstraints & { suppressLocalAudioPlayback: boolean; restrictOwnAudio: boolean };
type TabCaptureOptions = DisplayMediaStreamOptions &
  Record<"monitorTypeSurfaces" | "selfBrowserSurface" | "systemAudio" | "windowAudio", "exclude">;
type TabAudioSettings = MediaTrackSettings & { suppressLocalAudioPlayback?: boolean };

/** Set while this device is sharing. */
let sharing: { stop: () => void; confirmed: boolean } | null = null;
let schedule: Schedule | null = null;
let latencyMs = 0;
let scheduledNudgeMs = 0;
let lastHeardAt = 0;
/** Frames that are queued or playing. */
const queued = new Set<AudioBufferSourceNode>();
let loadedIn: AudioContext | null = null;

/** Needs a desktop browser on HTTPS or localhost. */
export const canShareSound = () =>
  typeof navigator !== "undefined" && window.isSecureContext && !!navigator.mediaDevices?.getDisplayMedia;

const setLive = (active: boolean) => {
  const { socket } = useGlobalStore.getState();
  if (socket?.readyState !== WebSocket.OPEN) return;
  sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.SET_LIVE_AUDIO, active } });
};

export const stopSharing = () => {
  if (!sharing) return;
  sharing.stop();
  sharing = null;
  setLive(false);
};

/** Admins can also end someone else's share. */
export const endLive = () => (sharing ? stopSharing() : setLive(false));

/** Hands over the sound of a track in pieces of the given number of samples. Gives a function that ends it. */
export const captureSound = async (
  track: MediaStreamTrack,
  onSound: (left: Float32Array, right: Float32Array, sampleRate: number) => void,
  size = 4096
) => {
  const context = audioContextManager.getContext();
  if (loadedIn !== context) {
    const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: "text/javascript" }));
    await context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    loadedIn = context;
  }
  const source = context.createMediaStreamSource(new MediaStream([track]));
  const capture = new AudioWorkletNode(context, "live-capture", { numberOfOutputs: 0, processorOptions: { size } });
  capture.port.onmessage = ({ data: [left, right] }: MessageEvent<[Float32Array, Float32Array]>) =>
    onSound(left, right, context.sampleRate);
  source.connect(capture);
  return () => {
    capture.port.onmessage = null;
    source.disconnect();
  };
};

export const startSharing = async () => {
  const audio: TabAudioConstraints = {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    // Silence the shared tab here, so this computer plays it in time with the others
    suppressLocalAudioPlayback: true,
    restrictOwnAudio: true,
  };
  // Browsers only offer sound together with a picture. The picture is never sent.
  // Tabs only: screens and windows can't be silenced here, so they would play ahead of everyone.
  const options: TabCaptureOptions = {
    video: { frameRate: 1, displaySurface: "browser" },
    audio,
    monitorTypeSurfaces: "exclude",
    selfBrowserSurface: "exclude",
    systemAudio: "exclude",
    windowAudio: "exclude",
  };
  const media = await navigator.mediaDevices.getDisplayMedia(options);
  const stopMedia = () => media.getTracks().forEach((track) => track.stop());

  try {
    const [track] = media.getAudioTracks();
    if (!track) {
      throw new Error('No sound was shared. Pick a browser tab and turn on "Also share tab audio".');
    }
    if (!(track.getSettings() as TabAudioSettings).suppressLocalAudioPlayback) {
      throw new Error(
        "That would echo, because this computer can't silence the original. Pick a tab in Chrome or Edge."
      );
    }

    let nextPlayAt = 0;
    const stopCapture = await captureSound(track, (left, right, sampleRate) => {
      const { socket, offsetEstimate, liveStreamerId, currentUser } = useGlobalStore.getState();
      const playAt = epochNow() + offsetEstimate + LIVE_DELAY_MS;
      nextPlayAt += (left.length / sampleRate) * 1000;
      // Follow the clock slowly, so late timers here don't reach the listeners
      const error = playAt - nextPlayAt;
      nextPlayAt += Math.abs(error) > 150 ? error : error * 0.02;

      if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > MAX_UNSENT_BYTES) return;
      if (!currentUser || liveStreamerId !== currentUser.clientId) return;
      socket.send(encodeLiveFrame(nextPlayAt, sampleRate, left, right));
    });

    stopSharing();
    sharing = {
      confirmed: false,
      stop: () => {
        stopCapture();
        stopMedia();
      },
    };
    media.getTracks().forEach((t) => (t.onended = stopSharing));

    const { isPlaying, broadcastPause } = useGlobalStore.getState();
    if (isPlaying) broadcastPause();
    setLive(true);
  } catch (error) {
    stopMedia();
    throw error;
  }
};

export const handleLiveAudioChange = (clientId: string | null) => {
  const { currentUser } = useGlobalStore.getState();
  useGlobalStore.setState({ liveStreamerId: clientId, liveLevel: 0, isLiveSilent: false });
  schedule = null;
  lastHeardAt = 0;

  if (!sharing) return;
  if (clientId && clientId === currentUser?.clientId) {
    sharing.confirmed = true;
  } else if (clientId || sharing.confirmed) {
    // Someone else is live, or the server dropped us
    sharing.stop();
    sharing = null;
    toast.error(clientId ? "Someone else is already sharing sound" : "Live sound stopped");
  }
};

export const playLiveFrame = (data: ArrayBuffer) => {
  const state = useGlobalStore.getState();
  const context = audioContextManager.getContext();
  if (state.isInitingSystem || context.state !== "running") return;

  const frame = decodeLiveFrame(data);
  if (!frame || frame.sampleRate < 8000 || frame.sampleRate > 96000) return;

  const liveLevel = loudness(frame.left) || loudness(frame.right);
  if (liveLevel > 0 || lastHeardAt === 0) lastHeardAt = frame.playAt;
  const isLiveSilent = frame.playAt - lastHeardAt > SILENCE_WARNING_MS;
  if (liveLevel !== state.liveLevel || isLiveSilent !== state.isLiveSilent) {
    useGlobalStore.setState({ liveLevel, isLiveSilent });
  }

  // A reading over 100ms counts as 0. Keep the last good one, or a device near that limit would jump back and forth
  latencyMs = getFilteredOutputLatencyMs() || latencyMs;
  const serverNow = epochNow() + state.offsetEstimate + state.nudgeOffsetMs;
  const target = context.currentTime + (frame.playAt - serverNow - latencyMs) / 1000;
  // Someone adjusting their timing should hear it at once, not drift there over seconds
  if (state.nudgeOffsetMs !== scheduledNudgeMs) schedule = null;
  scheduledNudgeMs = state.nudgeOffsetMs;
  const previousEnd = schedule?.end;
  schedule = scheduleFrame(schedule, target, context.currentTime, frame.left.length / frame.sampleRate);
  if (!schedule) return;
  // After a jump, sound queued on the old timing would overlap the new and echo
  const { start } = schedule;
  if (start !== previousEnd) {
    queued.forEach((node) => node.stop(start));
    queued.clear();
  }

  const buffer = context.createBuffer(2, frame.left.length, frame.sampleRate);
  buffer.copyToChannel(frame.left, 0);
  buffer.copyToChannel(frame.right, 1);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = schedule.rate;
  node.connect(audioContextManager.getInputNode());
  node.onended = () => queued.delete(node);
  queued.add(node);
  node.start(start);
};
