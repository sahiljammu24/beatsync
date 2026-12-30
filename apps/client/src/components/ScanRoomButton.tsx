"use client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { getScannedRoomId } from "@/lib/room";
import { ScanLine } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

const SCAN_INTERVAL_MS = 150;
const SCAN_WIDTH_PX = 640;

const getCameraError = (error: unknown) => {
  // Browsers only offer the camera on https pages and localhost
  if (!navigator.mediaDevices) return "The camera only works on a secure (https) link. Enter the 6-digit code instead.";
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError")
    return "Camera access is blocked. Allow it for this site in your browser, or enter the 6-digit code.";
  if (name === "NotFoundError") return "This device has no camera. Enter the 6-digit code instead.";
  return "The camera didn't start. Close other apps that use it, or enter the 6-digit code.";
};

const Scanner = ({ onScan }: { onScan: (roomId: string) => void }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState("");
  const handleScan = useEffectEvent(onScan);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout>;

    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    const start = async () => {
      const { default: jsQR } = await import("jsqr");
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const video = videoRef.current;
      // Closed while the browser was asking for permission
      if (stopped || !video) return stop();
      video.srcObject = stream;
      await video.play();

      const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const scan = () => {
        if (stopped) return;
        timer = setTimeout(scan, SCAN_INTERVAL_MS);
        if (!video.videoWidth) return;
        const width = Math.min(SCAN_WIDTH_PX, video.videoWidth);
        const height = Math.round((width * video.videoHeight) / video.videoWidth);
        context.canvas.width = width;
        context.canvas.height = height;
        context.drawImage(video, 0, 0, width, height);
        const code = jsQR(context.getImageData(0, 0, width, height).data, width, height, {
          inversionAttempts: "dontInvert",
        });
        if (!code?.data) return;
        const roomId = getScannedRoomId(code.data);
        if (!roomId) return setMessage("That isn't a PlayTogether room code. Use the one in the Invite window.");
        stop();
        handleScan(roomId);
      };
      scan();
    };

    start().catch((error) => {
      if (!stopped) setMessage(getCameraError(error));
      stop();
    });
    return stop;
  }, []);

  return (
    <>
      <video
        ref={videoRef}
        muted
        playsInline
        aria-label="Camera view"
        className="aspect-square w-full rounded-xl bg-neutral-800 object-cover"
      />
      <p role="status" className="text-sm text-neutral-300 empty:hidden">
        {message}
      </p>
    </>
  );
};

export const ScanRoomButton = ({ disabled, onScan }: { disabled: boolean; onScan: (roomId: string) => void }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="secondary"
          disabled={disabled}
          className="mt-4 h-12 w-full cursor-pointer rounded-full text-base"
        >
          <ScanLine /> Scan QR code
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 overflow-y-auto rounded-2xl border-neutral-700 bg-neutral-900 sm:max-w-sm">
        <DialogHeader className="text-left">
          <DialogTitle>Scan to join</DialogTitle>
          <DialogDescription>Point the camera at the code in the other device&apos;s Invite window.</DialogDescription>
        </DialogHeader>
        <Scanner
          onScan={(roomId) => {
            setIsOpen(false);
            onScan(roomId);
          }}
        />
      </DialogContent>
    </Dialog>
  );
};
