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

/** Bluetooth headphones drop to phone-call sound while their own microphone is used, so pick another one. */
export const pickMicrophone = (current: string, devices: Pick<MediaDeviceInfo, "kind" | "label" | "deviceId">[]) => {
  const isBluetooth = (label: string) => /bluetooth|hands-free|airpods|buds/i.test(label);
  if (!isBluetooth(current)) return null;
  return devices.find(({ kind, label }) => kind === "audioinput" && label && !isBluetooth(label))?.deviceId ?? null;
};

const openMicrophone = async () => {
  const { mediaDevices } = navigator;
  // Any clean-up of the voice makes phones play everything, music too, in phone-call quality.
  // Without headphones it has to stay on, or everyone would hear the music again through this microphone
  const isCleaned = !useVoiceCallStore.getState().hasHeadphones;
  const audio = { echoCancellation: isCleaned, noiseSuppression: isCleaned, autoGainControl: isCleaned };
  const media = await mediaDevices.getUserMedia({ audio });
  if (isCleaned) return media;
  const deviceId = pickMicrophone(media.getAudioTracks()[0].label, await mediaDevices.enumerateDevices());
  if (!deviceId) return media;
  try {
    const better = await mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: deviceId } } });
    media.getTracks().forEach((track) => track.stop());
    return better;
  } catch {
    return media; // the headset's own microphone still works
  }
};

const setInCall = (active: boolean) => {
  const { socket } = useGlobalStore.getState();
  if (socket?.readyState !== WebSocket.OPEN) return;
  sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.SET_IN_CALL, active } });
};

export const setMuted = (clientId: string, isMuted: boolean) => {
  const { socket } = useGlobalStore.getState();
  if (socket?.readyState !== WebSocket.OPEN) return;
  sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.SET_MUTED, clientId, isMuted } });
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
    media = await openMicrophone();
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
      setInCall(false); // someone else joining meanwhile can already have put this device on the call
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

export const setHasHeadphones = (hasHeadphones: boolean) => {
  useVoiceCallStore.setState({ hasHeadphones });
  if (!mic) return;
  leaveCall();
  void joinCall();
};

const isMuted = () => {
  const { mutedIds, currentUser } = useGlobalStore.getState();
  return !currentUser?.isAdmin && mutedIds.includes(getClientId());
};

export const toggleMicrophone = () => {
  if (!useVoiceCallStore.getState().isOn || !canTalk()) return;
  if (mic) leaveCall();
  else if (isMuted()) toast.error("An admin muted you. Ask them to unmute you.", { id: "call" });
  else void joinCall();
};

export const handleCallChange = (callers: CallerType[], mutedIds: string[]) => {
  const wasMuted = isMuted();
  useGlobalStore.setState({ callers, mutedIds });
  if (wasMuted && !isMuted()) toast.success("You can talk again.", { id: "call" });
  if (!mic || callers.some((caller) => caller.clientId === getClientId())) return;
  if (mutedIds.includes(getClientId())) {
    leaveCall();
    toast.error("An admin muted you.", { id: "call" });
  } else if (callers.length >= MAX_CALLERS) {
    leaveCall();
    toast.error(`The call is full. ${MAX_CALLERS} people can talk at once.`, { id: "call" });
  } else {
    setInCall(true); // the connection was lost and is back
  }
};

/** Voices go past the music's volume and filter, through their own volume and a limiter against crackling. */
let voiceOut: { context: BaseAudioContext; gain: GainNode } | null = null;
const getVoiceOut = (context: AudioContext) => {
  if (voiceOut?.context !== context) {
    const gain = context.createGain();
    gain
      .connect(new DynamicsCompressorNode(context, { threshold: -6, knee: 0, ratio: 20 }))
      .connect(context.destination);
    voiceOut = { context, gain };
  }
  voiceOut.gain.gain.value = useVoiceCallStore.getState().volume;
  return voiceOut.gain;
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
  node.connect(getVoiceOut(context));
  node.start(start);
  voiceEnds.set(frame.voiceId, start + buffer.duration);
};
