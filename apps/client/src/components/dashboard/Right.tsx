import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUnreadChat } from "@/store/chat";
import { MessageCircle, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { ScrollArea } from "../ui/scroll-area";
import { Chat } from "./right/Chat";
import { SpatialAudio } from "./right/SpatialAudio";

export const UnreadDot = () => (
  <span className="absolute top-1 left-1/2 ml-2.5 size-2 rounded-full bg-primary-400">
    <span className="sr-only">New messages</span>
  </span>
);

export const Right = () => {
  const [tab, setTab] = useState("chat");
  const hasUnreadChat = useUnreadChat(tab === "chat");

  return (
    <div className="flex h-full w-80 shrink-0 flex-col border-l border-neutral-800 bg-neutral-900">
      <Tabs value={tab} onValueChange={setTab} className="flex h-full flex-col">
        <div className="shrink-0 border-b border-neutral-800 p-2">
          <TabsList className="w-full bg-neutral-800">
            <TabsTrigger value="chat" className="relative">
              <MessageCircle className="size-3.5" />
              Chat
              {hasUnreadChat && <UnreadDot />}
            </TabsTrigger>
            <TabsTrigger value="sound">
              <SlidersHorizontal className="size-3.5" />
              Sound
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="chat" className="h-full flex-1 overflow-hidden">
          <Chat />
        </TabsContent>
        <TabsContent value="sound" className="h-full flex-1 overflow-auto">
          <ScrollArea className="h-full">
            <SpatialAudio />
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );
};
