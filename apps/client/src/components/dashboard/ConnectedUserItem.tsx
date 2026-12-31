"use client";
import { useIsMobile } from "@/hooks/useIsMobile";
import { generateName } from "@/lib/randomNames";
import { cn } from "@/lib/utils";
import { useGlobalStore } from "@/store/global";
import { useRoomStore } from "@/store/room";
import { sendWSRequest } from "@/utils/ws";
import { ClientActionEnum, ClientDataType, MAX_USERNAME_LENGTH } from "@beatsync/shared";
import { TooltipPortal } from "@radix-ui/react-tooltip";
import { Check, Crown, Dices, MoreVertical, Pencil, User, X } from "lucide-react";
import { motion } from "motion/react";
import { memo, useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "../ui/avatar";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "../ui/tooltip";
import { MicSign, MuteMenuItem } from "./VoiceCall";

export interface ConnectedUserItemProps {
  client: ClientDataType;
  isCurrentUser: boolean;
  isAdmin: boolean;
  onSetAdmin: (clientId: string, isAdmin: boolean) => void;
}

// Location content shared between Tooltip and Popover - extracted outside render
const LocationContent = ({ client }: { client: ClientDataType }) => (
  <div className="space-y-1.5">
    <div className="flex items-center gap-2">
      <div className="w-3 flex justify-center">
        {client.isAdmin ? (
          <Crown className="h-2.5 w-2.5 text-primary-400" fill="currentColor" />
        ) : (
          <User className="h-3 w-3 text-muted-foreground" />
        )}
      </div>
      <p className="font-medium text-xs text-foreground">{client.username}</p>
    </div>
    {client.location ? (
      <div className="space-y-1 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <div className="w-3 flex justify-center">
            <span className="text-sm">{client.location.flagEmoji}</span>
          </div>
          <span className="text-foreground/70">
            {[[client.location.city, client.location.region].filter(Boolean).join(", "), client.location.country]
              .filter(Boolean)
              .join(" • ")}
          </span>
        </div>
      </div>
    ) : (
      <div className="flex items-center gap-2">
        <div className="w-3"></div>
        <p className="text-xs text-muted-foreground/60 italic">No location data</p>
      </div>
    )}
  </div>
);

const RenameForm = ({ currentName, onClose }: { currentName: string; onClose: () => void }) => {
  const [name, setName] = useState(currentName);
  const trimmed = name.trim();

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    if (trimmed !== currentName) {
      useRoomStore.getState().setUsername(trimmed);
      // While reconnecting there is nothing to send: the new connection carries the saved name
      const { socket } = useGlobalStore.getState();
      if (socket?.readyState === WebSocket.OPEN) {
        sendWSRequest({ ws: socket, request: { type: ClientActionEnum.enum.SET_USERNAME, username: trimmed } });
      }
    }
    onClose();
  };

  return (
    <form onSubmit={save} className="flex min-w-0 flex-1 items-center gap-1">
      <Input
        autoFocus
        aria-label="Your name"
        autoComplete="nickname"
        maxLength={MAX_USERNAME_LENGTH}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onFocus={(event) => event.target.select()}
        onKeyDown={(event) => event.key === "Escape" && onClose()}
        className="border-neutral-700 bg-neutral-800 px-2"
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setName(generateName())}
        aria-label="Random name"
        title="Random name"
        className="shrink-0"
      >
        <Dices />
      </Button>
      <Button type="submit" size="icon" disabled={!trimmed} aria-label="Save name" className="shrink-0">
        <Check />
      </Button>
      <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Cancel" className="shrink-0">
        <X />
      </Button>
    </form>
  );
};

export const ConnectedUserItem = memo<ConnectedUserItemProps>(({ client, isCurrentUser, isAdmin, onSetAdmin }) => {
  const isMobile = useIsMobile();
  const [showLocation, setShowLocation] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);

  const avatarContent = (
    <div className="relative">
      <Avatar className="h-8 w-8">
        <AvatarImage src={client.location?.flagSvgURL} className="object-cover w-full h-full" />
        <AvatarFallback className={isCurrentUser ? "bg-primary-400 text-primary-foreground" : "bg-neutral-600"}>
          {client.username
            .split(/[\s-]+/)
            .map((part) => part[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()}{" "}
        </AvatarFallback>
      </Avatar>
      {/* Admin crown indicator */}
      {client.isAdmin && (
        <div className="absolute -top-1 -right-0.5 bg-primary-400 rounded-full p-0.5">
          <Crown className="h-2.5 w-2.5 text-primary-foreground" fill="currentColor" />
        </div>
      )}
    </div>
  );

  return (
    <motion.div
      className={cn(
        "flex items-center gap-2 p-1.5 rounded-md transition-all duration-300 text-sm",
        client.isCreator ? "bg-sky-500/10" : isCurrentUser ? "bg-primary-400/10" : "bg-transparent"
      )}
      initial={{ opacity: 0.8 }}
      animate={{
        opacity: 1,
        scale: 1,
      }}
      transition={{ duration: 0.3 }}
    >
      {/* Conditionally render Tooltip (desktop) or Popover (mobile) */}
      {isMobile ? (
        <Popover open={showLocation} onOpenChange={setShowLocation}>
          <PopoverTrigger asChild>
            <button aria-label={`About ${client.username}`} onClick={() => setShowLocation(!showLocation)}>
              {avatarContent}
            </button>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="center"
            className="bg-background/95 backdrop-blur-sm border-border/50 px-3 py-2 tabular-nums w-auto"
          >
            <LocationContent client={client} />
          </PopoverContent>
        </Popover>
      ) : (
        <Tooltip delayDuration={100}>
          <TooltipTrigger asChild>{avatarContent}</TooltipTrigger>
          <TooltipPortal>
            <TooltipContent
              side="top"
              align="center"
              collisionPadding={8}
              className="bg-background/95 backdrop-blur-sm border-border/50 px-3 py-2 tabular-nums"
            >
              <LocationContent client={client} />
            </TooltipContent>
          </TooltipPortal>
        </Tooltip>
      )}
      {isRenaming ? (
        <RenameForm currentName={client.username} onClose={() => setIsRenaming(false)} />
      ) : (
        <div className="min-w-0 truncate text-sm font-medium">{client.username}</div>
      )}
      <MicSign client={client} />
      {isCurrentUser && !isRenaming && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setIsRenaming(true)}
          aria-label="Change your name"
          title="Change your name"
          className="shrink-0 text-neutral-400 hover:text-white"
        >
          <Pencil />
        </Button>
      )}
      {(client.isCreator || isCurrentUser) && !isRenaming && (
        <Badge
          variant="outline"
          className={cn("ml-auto shrink-0", client.isCreator && "border-transparent bg-sky-600 text-sky-50")}
        >
          {client.isCreator ? "Creator" : "You"}
        </Badge>
      )}
      {/* Admin controls dropdown - only show if current user is admin and not targeting self */}
      {isAdmin && !isCurrentUser && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Options for ${client.username}`}
              className="ml-auto size-9 p-0 hover:bg-neutral-700/50"
            >
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <MuteMenuItem client={client} />
            {client.isAdmin ? (
              <DropdownMenuItem onClick={() => onSetAdmin(client.clientId, false)} className="text-xs">
                <Crown className="h-3 w-3 mr-2 text-red-500" />
                Remove as admin
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => onSetAdmin(client.clientId, true)} className="text-xs">
                <Crown className="h-3 w-3 mr-2 text-primary-400" />
                Make admin
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </motion.div>
  );
});

ConnectedUserItem.displayName = "ConnectedUserItem";
