"use client";
import { getInviteUrl, getShareTargets } from "@/lib/urls";
import { useRoomStore } from "@/store/room";
import { Check, Copy, Share, UserPlus } from "lucide-react";
import QRCodeLib from "qrcode";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "../ui/dialog";

const CAN_SHARE = typeof navigator !== "undefined" && "share" in navigator;

export const RoomQRCode = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const linkRef = useRef<HTMLInputElement>(null);
  const roomId = useRoomStore((state) => state.roomId);
  const roomUrl = getInviteUrl();

  useEffect(() => {
    if (!isOpen || !roomUrl) return;
    // Dark on light: many phone cameras can't read an inverted code
    QRCodeLib.toDataURL(roomUrl, { margin: 0, errorCorrectionLevel: "M", scale: 20 }, (err, url) => {
      if (!err) setQrCodeDataUrl(url);
    });
  }, [isOpen, roomUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(roomUrl);
    } catch {
      // Plain http pages, such as a phone on the local network, have no clipboard API
      linkRef.current?.select();
      if (!document.execCommand("copy")) {
        toast.error("Couldn't copy. Press and hold the link to copy it.");
        return;
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    try {
      await navigator.share({ title: `PlayTogether room ${roomId}`, url: roomUrl });
    } catch {
      // Share sheet dismissed
    }
  };

  return (
    <>
      <Button size="sm" onClick={() => setIsOpen(true)} className="cursor-pointer rounded-full px-4">
        <UserPlus /> Invite
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 gap-5 overflow-y-auto rounded-2xl border-neutral-700 bg-neutral-900 sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle>Invite people to this room</DialogTitle>
            <DialogDescription>
              {process.env.NEXT_PUBLIC_LAN_HOST
                ? "This link works for devices on the same Wi-Fi as you."
                : "Anyone with the link can join and listen."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-4 rounded-xl bg-primary-400 p-4 text-primary-foreground">
            <div className="size-32 shrink-0 rounded-lg bg-[#fff] p-2.5 sm:size-36">
              {qrCodeDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element -- data URL from QR code generation, not a remote image
                <img src={qrCodeDataUrl} alt={`QR code for room ${roomId}`} className="size-full" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-sm">Scan with a phone camera, or enter the code</p>
              <p className="mt-2 text-3xl font-bold tabular-nums sm:text-4xl">{roomId}</p>
            </div>
          </div>

          <div className="flex gap-2">
            <input
              ref={linkRef}
              readOnly
              value={roomUrl}
              aria-label="Room link"
              onFocus={(e) => e.target.select()}
              className="h-11 min-w-0 flex-1 truncate rounded-lg border border-neutral-700 bg-neutral-800 px-3 text-sm text-white outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            />
            <Button autoFocus onClick={handleCopy} className="h-11 min-w-28 cursor-pointer rounded-lg">
              {copied ? <Check /> : <Copy />}
              <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            {getShareTargets(roomId, roomUrl).map(({ label, href }) => (
              <Button key={label} asChild variant="secondary" className="h-11 flex-1 rounded-lg">
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {label}
                </a>
              </Button>
            ))}
            {CAN_SHARE && (
              <Button variant="secondary" onClick={handleShare} className="h-11 flex-1 cursor-pointer rounded-lg">
                <Share /> More
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};
