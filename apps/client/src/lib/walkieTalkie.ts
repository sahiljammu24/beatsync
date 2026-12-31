import { audioContextManager } from "@/lib/audioContextManager";
import { captureSound } from "@/lib/liveAudio";
import { decodeVoiceFrame, encodeVoiceFrame } from "@/lib/liveFrames";
import { useGlobalStore } from "@/store/global";
import { useWalkieTalkieStore } from "@/store/walkieTalkie";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, MAX_TALK_MS } from "@beatsync/shared";
import { toast } from "sonner";

// Spare time for frames that arrive late. Voice plays as soon as it can, not in step with the other devices
const CUSHION_S = 0.15;
// Skip sound instead of falling further behind
const MAX_BEHIND_S = 0.8;
const MAX_UNSENT_BYTES = 32 * 1024;
/** Letting go this soon is a tap, which leaves the microphone on until the next tap. */
const TAP_MS = 400;

/** Set while the microphone is on or starting. */
let hold: { stop: () => void; confirmed: boolean; since: number } | null = null;
let voiceEnd = 0;

export const canTalk = () =>
  typeof navigator !== "undefined" && window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

/** iPhones refuse the microphone while the page is set to only play sound. */
const setAudioSession = (type: "playback" | "play-and-record") => {
  const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
  if (audioSession) audioSession.type = type;
};

const setTalking = (active: boolean) => {
  const { socket } = useGlobalStore.getState();
  if (socket?.readyState !== WebSocket.OPEN) return;
  sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.SET_TALKING, active } });
};

export const stopTalking = () => {
  if (!hold) return;
  const { stop } = hold;
  hold = null;
  stop();
  setAudioSession("playback");
  setTalking(false);
};

export const pressTalk = () => {
  if (hold) stopTalking();
  else void startTalking();
};

export const releaseTalk = () => {
  if (hold && performance.now() - hold.since >= TAP_MS) stopTalking();
};

export const turnWalkieTalkie = (isOn: boolean) => {
  if (!isOn) stopTalking();
  useWalkieTalkieStore.setState({ isOn });
};

const startTalking = async () => {
  const mine = { stop: () => {}, confirmed: false, since: performance.now() };
  hold = mine;
  let media: MediaStream | null = null;
  const stopMedia = () => media?.getTracks().forEach((track) => track.stop());

  try {
    setAudioSession("play-and-record");
    media = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    // Answering the browser's question means letting go of the button
    if (hold !== mine) {
      if (!hold) setAudioSession("playback");
      if (performance.now() - mine.since > 1000)
        toast("Your microphone is ready. Tap or hold to talk.", { id: "talk" });
      return stopMedia();
    }

    const stopCapture = await captureSound(media.getAudioTracks()[0], (left, _right, sampleRate) => {
      const { socket, talkerId, currentUser } = useGlobalStore.getState();
      if (!currentUser || talkerId !== currentUser.clientId) return;
      audioContextManager.duckMusic();
      if (socket?.readyState !== WebSocket.OPEN || socket.bufferedAmount > MAX_UNSENT_BYTES) return;
      socket.send(encodeVoiceFrame(sampleRate, left));
    });
    const timeout = setTimeout(() => {
      toast("You can talk for a minute at a time.", { id: "talk" });
      stopTalking();
    }, MAX_TALK_MS);
    mine.stop = () => {
      clearTimeout(timeout);
      stopCapture();
      stopMedia();
    };
    if (hold !== mine) return mine.stop();
    setTalking(true);
  } catch (error) {
    stopMedia();
    if (hold === mine) {
      hold = null;
      setAudioSession("playback");
    }
    const isBlocked = error instanceof DOMException && error.name === "NotAllowedError";
    console.error("Couldn't start talking:", error);
    toast.error(
      isBlocked ? "Allow the microphone in your browser's site settings to talk." : "Couldn't use your microphone.",
      { id: "talk" }
    );
  }
};

export const handleTalkingChange = (clientId: string | null) => {
  useGlobalStore.setState({ talkerId: clientId });
  if (!hold) return;
  const { currentUser, connectedClients } = useGlobalStore.getState();
  if (clientId && clientId === currentUser?.clientId) {
    hold.confirmed = true;
  } else if (clientId || hold.confirmed) {
    stopTalking();
    const name = connectedClients.find((client) => client.clientId === clientId)?.username ?? "Someone else";
    if (clientId) toast(`${name} is talking. Try again in a moment.`, { id: "talk" });
  }
};

export const playVoiceFrame = (data: ArrayBuffer) => {
  const context = audioContextManager.getContext();
  if (!useWalkieTalkieStore.getState().isOn || useGlobalStore.getState().isInitingSystem || context.state !== "running")
    return;
  const frame = decodeVoiceFrame(data);
  if (!frame || frame.sampleRate < 8000 || frame.sampleRate > 96000) return;

  const now = context.currentTime;
  if (voiceEnd < now) voiceEnd = now + CUSHION_S;
  if (voiceEnd > now + MAX_BEHIND_S) return;
  audioContextManager.duckMusic();

  const buffer = context.createBuffer(1, frame.samples.length, frame.sampleRate);
  buffer.copyToChannel(frame.samples, 0);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.connect(context.destination); // past the music's volume and filter
  node.start(voiceEnd);
  voiceEnd += buffer.duration;
};
