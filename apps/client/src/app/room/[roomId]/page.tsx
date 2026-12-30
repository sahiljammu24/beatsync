import { NewSyncer } from "@/components/NewSyncer";
import { Button } from "@/components/ui/button";
import { DEMO_ROOM_ID, IS_DEMO_MODE } from "@/lib/demo";
import { validateFullRoomId } from "@/lib/room";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

// Force dynamic rendering and disable caching
export const dynamic = "force-dynamic";
export const revalidate = 0;

interface RoomPageProps {
  params: Promise<{ roomId: string }>;
}

export async function generateMetadata({ params }: RoomPageProps): Promise<Metadata> {
  const { roomId } = await params;
  if (!validateFullRoomId(roomId)) return {};
  return {
    title: `Join room ${roomId} on PlayTogether`,
    description: "Open the link and press Start listening. Every device in the room plays the same song, in time.",
  };
}

export default async function Page({ params }: RoomPageProps) {
  const { roomId } = await params;

  if (IS_DEMO_MODE && roomId !== DEMO_ROOM_ID) {
    redirect("/");
  }

  if (!validateFullRoomId(roomId)) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-2xl font-bold">This room link isn&apos;t right</h1>
        <p className="text-neutral-400">
          Room codes have 6 digits. Ask for the link again, or enter the code yourself.
        </p>
        <Button asChild className="mt-3 h-12 rounded-full px-6 text-base">
          <Link href="/">Enter a code</Link>
        </Button>
      </main>
    );
  }

  return <NewSyncer roomId={roomId} />;
}
