"use client";
import { Button } from "@/components/ui/button";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { fetchActiveRooms } from "@/lib/api";
import { validateFullRoomId, validatePartialRoomId } from "@/lib/room";
import { useRoomStore } from "@/store/room";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { ActiveRooms } from "./ActiveRooms";
import { DeviceScene } from "./DeviceScene";
import { NameForm } from "./room/NameForm";
import { ScanRoomButton } from "./ScanRoomButton";
import { ThemeToggle } from "./ThemeToggle";
// import { AnnouncementBanner } from "./AnnouncementBanner";

interface JoinFormData {
  roomId: string;
}

export const Join = () => {
  const [isJoining, setIsJoining] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const username = useRoomStore((state) => state.username);
  const loadUsername = useRoomStore((state) => state.loadUsername);

  useEffect(() => {
    if (username === null) loadUsername();
  }, [username, loadUsername]);

  const {
    handleSubmit,
    formState: { errors },
    control,
  } = useForm<JoinFormData>({
    defaultValues: {
      roomId: "",
    },
  });

  const { data: numActiveUsers } = useQuery({
    queryKey: ["active-rooms"],
    queryFn: fetchActiveRooms,
    refetchInterval: 300, // Poll every
  });

  const router = useRouter();

  const onSubmit = (data: JoinFormData) => {
    setIsJoining(true);
    // Validate roomId
    if (!validateFullRoomId(data.roomId)) {
      toast.error("Invalid room code. Please enter 6 digits.");
      setIsJoining(false);
      return;
    }

    router.push(`/room/${data.roomId}`);
  };

  const handleCreateRoom = () => {
    setIsCreating(true);

    // Generate a random 6-digit room ID
    const newRoomId = Math.floor(100000 + Math.random() * 900000).toString();

    router.push(`/room/${newRoomId}`);
  };

  const isBusy = isJoining || isCreating;

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-6xl grid-cols-1 content-center gap-8 px-4 py-8 lg:grid-cols-[1fr_24rem] lg:items-center lg:gap-16 lg:px-8">
      {/* <AnnouncementBanner /> */}
      <section>
        <div className="mb-4 flex items-center justify-between lg:mb-8">
          <p className="text-base font-semibold text-primary-400">PlayTogether</p>
          <ThemeToggle />
        </div>
        <h1 className="text-4xl font-extrabold tracking-tight text-balance text-white sm:text-5xl lg:text-6xl">
          One song on every device, in time
        </h1>
        <p className="mt-4 max-w-md text-base leading-relaxed text-neutral-300 lg:text-lg">
          Open the same room on your phones, laptops and tablets. PlayTogether plays them together, like one set of
          speakers.
        </p>
        <DeviceScene className="mt-6 w-full max-w-xs lg:mt-10 lg:max-w-xl" />
      </section>

      <section className="min-w-0">
        {username === null ? (
          <div className="h-52 rounded-2xl border border-neutral-800 bg-neutral-900" />
        ) : !username || isRenaming ? (
          <NameForm
            hint="People in your room will see it. You can change it later."
            submitLabel="Continue"
            onDone={() => setIsRenaming(false)}
          />
        ) : (
          <div className="rounded-2xl border border-neutral-800 bg-neutral-900 p-5 sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3 border-b border-neutral-800 pb-4 text-sm">
              <p className="min-w-0 truncate text-neutral-400">
                Your name: <span className="font-medium text-white">{username}</span>
              </p>
              <button
                type="button"
                onClick={() => setIsRenaming(true)}
                disabled={isBusy}
                aria-label="Change your name"
                className="-my-2 shrink-0 cursor-pointer rounded py-2 font-medium text-primary-400 hover:text-primary-300"
              >
                Change
              </button>
            </div>
            <h2 className="text-lg font-medium text-white">Join a room</h2>
            <p className="mt-1 text-sm text-neutral-400">
              Enter the 6-digit code from another device, or scan its QR code.
            </p>

            <form onSubmit={handleSubmit(onSubmit)} className="mt-5">
              <Controller
                control={control}
                name="roomId"
                rules={{ required: "Room code is required" }}
                render={({ field }) => (
                  <InputOTP
                    autoFocus
                    aria-label="Room code"
                    maxLength={6}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    data-lpignore="true"
                    data-1p-ignore
                    data-form-type="other"
                    disabled={isBusy}
                    value={field.value}
                    onChange={(value) => {
                      // Only set the value if it contains only digits
                      if (validatePartialRoomId(value)) {
                        field.onChange(value);

                        // Auto-submit when 6 digits are entered
                        if (value.length === 6) {
                          // Small delay to ensure UI updates before submission
                          setTimeout(() => {
                            handleSubmit(onSubmit)();
                          }, 100);
                        }
                      }
                    }}
                  >
                    <InputOTPGroup className="w-full justify-between">
                      {Array.from({ length: 6 }).map((_, index) => (
                        <InputOTPSlot
                          key={index}
                          index={index}
                          className="h-13 w-11 rounded-lg border border-neutral-700 bg-neutral-800 text-xl font-medium first:rounded-l-lg last:rounded-r-lg"
                        />
                      ))}
                    </InputOTPGroup>
                  </InputOTP>
                )}
              />
              <p role="status" className="mt-2 text-sm text-neutral-400 empty:hidden">
                {errors.roomId ? (
                  <span className="text-red-400">{errors.roomId.message}</span>
                ) : isJoining ? (
                  "Joining room..."
                ) : null}
              </p>
            </form>
            <ScanRoomButton disabled={isBusy} onScan={(roomId) => onSubmit({ roomId })} />

            <div className="mt-6 border-t border-neutral-800 pt-6">
              <Button
                type="button"
                onClick={handleCreateRoom}
                disabled={isBusy}
                className="h-12 w-full cursor-pointer rounded-full text-base"
              >
                {isCreating && <Loader2 className="animate-spin" />}
                {isCreating ? "Creating room..." : "Create a new room"}
              </Button>
            </div>
          </div>
        )}

        <p className="mt-4 text-center text-sm text-neutral-500">
          {"Use your device's own speakers. Bluetooth adds delay."}
        </p>
        {numActiveUsers ? (
          <p className="mt-1 text-center text-sm text-neutral-500">
            {numActiveUsers} {numActiveUsers === 1 ? "person" : "people"} listening now
          </p>
        ) : null}

        <ActiveRooms />

        <nav className="mt-6 flex justify-center gap-5 text-sm text-neutral-400">
          <Link href="/privacy" className="py-2 underline hover:text-white">
            Privacy policy
          </Link>
          <Link href="/terms" className="py-2 underline hover:text-white">
            Terms of service
          </Link>
        </nav>
      </section>
    </main>
  );
};
