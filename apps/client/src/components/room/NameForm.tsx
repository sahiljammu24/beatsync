"use client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { generateName } from "@/lib/randomNames";
import { useRoomStore } from "@/store/room";
import { MAX_USERNAME_LENGTH } from "@beatsync/shared";
import { Dices } from "lucide-react";
import { useState } from "react";

interface NameFormProps {
  hint: string;
  submitLabel: string;
  onDone?: () => void;
}

/** Asked on the home page, or in the room for people who open an invite link. */
export const NameForm = ({ hint, submitLabel, onDone }: NameFormProps) => {
  const username = useRoomStore((state) => state.username);
  const setUsername = useRoomStore((state) => state.setUsername);
  const [name, setName] = useState(username ?? "");
  const trimmed = name.trim();

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed) return;
        setUsername(trimmed);
        onDone?.();
      }}
      className="w-full rounded-2xl border border-neutral-800 bg-neutral-900 p-5 sm:p-6"
    >
      <label htmlFor="name" className="block text-lg font-medium text-white">
        What&apos;s your name?
      </label>
      <p id="name-hint" className="mt-1 text-sm text-neutral-400">
        {hint}
      </p>
      <div className="mt-5 flex gap-2">
        <Input
          id="name"
          autoFocus
          autoComplete="nickname"
          aria-describedby="name-hint"
          placeholder="Your name"
          maxLength={MAX_USERNAME_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="h-12 rounded-lg border-neutral-700 bg-neutral-800 text-base md:text-base"
        />
        <Button
          type="button"
          variant="outline"
          aria-label="Random name"
          onClick={() => setName(generateName())}
          className="h-12 cursor-pointer rounded-lg border-neutral-700 bg-neutral-800 text-neutral-200"
        >
          <Dices /> Random
        </Button>
      </div>
      <Button type="submit" disabled={!trimmed} className="mt-3 h-12 w-full cursor-pointer rounded-full text-base">
        {submitLabel}
      </Button>
    </form>
  );
};
