import { useGlobalStore } from "@/store/global";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, type REACTIONS } from "@beatsync/shared";
import { create } from "zustand";

type Emoji = (typeof REACTIONS)[number];
interface Reaction {
  id: number;
  emoji: Emoji;
  username: string;
  left: number; // where on the screen it rises, in percent
}

const MAX_ON_SCREEN = 30;
const ON_SCREEN_MS = 3000; // as long as the animation
let nextId = 0;

/** The emoji floating up right now. */
export const useReactionStore = create<{ reactions: Reaction[] }>(() => ({ reactions: [] }));

export const showReaction = (emoji: Emoji, clientId: string) => {
  if (document.hidden) return; // they would all rise at once on coming back
  const sender = useGlobalStore.getState().connectedClients.find((client) => client.clientId === clientId);
  const reaction = { id: nextId++, emoji, username: sender?.username ?? "", left: 10 + Math.random() * 75 };
  useReactionStore.setState((state) => ({ reactions: [...state.reactions, reaction].slice(-MAX_ON_SCREEN) }));
  setTimeout(
    () => useReactionStore.setState((state) => ({ reactions: state.reactions.filter((it) => it !== reaction) })),
    ON_SCREEN_MS
  );
};

export const sendReaction = (emoji: Emoji) => {
  const { socket } = useGlobalStore.getState();
  if (socket) sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.REACT, emoji } });
};
