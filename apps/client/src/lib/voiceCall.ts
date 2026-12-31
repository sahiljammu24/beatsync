import { audioContextManager } from "@/lib/audioContextManager";
import { getClientId } from "@/lib/clientId";
import { captureSound } from "@/lib/liveAudio";
import { createVoiceGate, decodeVoiceFrame, encodeVoiceFrame } from "@/lib/liveFrames";
import { useGlobalStore } from "@/store/global";
import { useVoiceCallStore } from "@/store/voiceCall";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, MAX_CALLERS, type CallerType } from "@beatsync/shared";
import { toast } from "sonner";

const PIECE_SAMPLES = 2048; // about 45 ms, so answers come quickly
// Spare time for frames that arrive late. Voices play as soon as they can, not in step with the other devices
const CUSHION_S = 0.12;
// Skip sound instead of falling further behind
const MAX_BEHIND_S = 0.5;
const MAX_UNSENT_BYTES = 32 * 1024;
const SPEAKING_MS = 400;

/** Set while this device's microphone is on or starting. */
let mic: { stop: () => void } | null = null;
/** When each caller's sound so far ends, in the audio clock. */
const voiceEnds = new Map<number, number>();
const speakingTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const canTalk = () =>
  typeof navigator !== "undefined" && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

let micTimer: ReturnType<typeof setTimeout> | undefined;
/** Lets the music carry on if the phone interrupts it in the next few seconds. */
const expectInterruption = () => {
  useGlobalStore.setState({ isMicChanging: true });
  clearTimeout(micTimer);
  micTimer = setTimeout(() => useGlobalStore.setState({ isMicChanging: false }), 3000);
};

/** iPhones refuse the microphone while the page is set to only play sound. */
const setAudioSession = (type: "playback" | "play-and-record") => {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (audioSession) audioSession.type = type;
};

const setInCall = (active: boolean) => {
  const { socket } = useGlobalStore.getState();
  if (socket?.readyState !== WebSocket.OPEN) return;
  sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.SET_IN_CALL, active } });
};

const markSpeaking = (clientId: string) => {
  if (speakingTimers.has(clientId)) clearTimeout(speakingTimers.get(clientId));
  else useGlobalStore.setState(({ speakingIds }) => ({ speakingIds: [...speakingIds, clientId] }));
  const stop = () => {
    speakingTimers.delete(clientId);
    useGlobalStore.setState(({ speakingIds }) => ({ speakingIds: speakingIds.filter((id) => id !== clientId) }));
  };
  speakingTimers.set(clientId, setTimeout(stop, SPEAKING_MS));
};

export const leaveCall = () => {
  if (!mic) return;
  expectInterruption();
  mic.stop();
  mic = null;
  setAudioSession("playback");
  setInCall(false);
};

export const joinCall = async () => {
  if (mic) return;
  const mine = { stop: () => {} };
  mic = mine;
  let media: MediaStream | null = null;
  const stopMedia = () => media?.getTracks().forEach((track) => track.stop());

  try {
    expectInterruption();
    setAudioSession("play-and-record");
    media = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (mic !== mine) return stopMedia();
    expectInterruption(); // again, as the permission question can take a while
    const [track] = media.getAudioTracks();
    track.onended = leaveCall; // unplugged, or taken away by the browser

    const me = getClientId();
    const gate = createVoiceGate();
    const stopCapture = await captureSound(
      track,
      (left, _right, sampleRate) => {
        const { socket, callers } = useGlobalStore.getState();
        const pieces = gate(left);
        if (pieces.length === 0 || !callers.some((caller) => caller.clientId === me)) return;
        markSpeaking(me);
        if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > MAX_UNSENT_BYTES) return;
        for (const piece of pieces) socket.send(encodeVoiceFrame(sampleRate, piece));
      },
      PIECE_SAMPLES
    );
    mine.stop = () => {
      stopCapture();
      stopMedia();
    };
    if (mic !== mine) return mine.stop();
    setInCall(true);
  } catch (error) {
    stopMedia();
    if (mic === mine) {
      mic = null;
      setAudioSession("playback");
    }
    const isBlocked = error instanceof DOMException && error.name === "NotAllowedError";
    console.error("Couldn't join the call:", error);
    toast.error(
      isBlocked ? "Allow the microphone in your browser's site settings to talk." : "Couldn't use your microphone.",
      { id: "call" }
    );
  }
};

export const turnVoiceCall = (isOn: boolean) => {
  if (!isOn) leaveCall();
  useVoiceCallStore.setState({ isOn });
};

export const handleCallChange = (callers: CallerType[]) => {
  useGlobalStore.setState({ callers });
  if (!mic || callers.some((caller) => caller.clientId === getClientId())) return;
  if (callers.length >= MAX_CALLERS) {
    leaveCall();
    toast.error(`The call is full. ${MAX_CALLERS} people can talk at once.`, { id: "call" });
  } else {
    setInCall(true); // the connection was lost and is back
  }
};

export const playVoiceFrame = (data: ArrayBuffer) => {
  const context = audioContextManager.getContext();
  const { isInitingSystem, callers } = useGlobalStore.getState();
  if (!useVoiceCallStore.getState().isOn || isInitingSystem || context.state !== "running") return;
  const frame = decodeVoiceFrame(data);
  if (!frame || frame.sampleRate < 8000 || frame.sampleRate > 96000) return;
  const caller = callers.find(({ voiceId }) => voiceId === frame.voiceId);
  if (!caller) return;

  const now = context.currentTime;
  let start = voiceEnds.get(frame.voiceId) ?? 0;
  if (start < now) start = now + CUSHION_S;
  if (start > now + MAX_BEHIND_S) return;
  markSpeaking(caller.clientId);

  const buffer = context.createBuffer(1, frame.samples.length, frame.sampleRate);
  buffer.copyToChannel(frame.samples, 0);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.connect(context.destination); // past the music's volume and filter
  node.start(start);
  voiceEnds.set(frame.voiceId, start + buffer.duration);
};
