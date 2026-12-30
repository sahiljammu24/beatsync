import type { ClientDataType } from "@beatsync/shared";
import { getYouTubeId, R2_AUDIO_FILE_NAME_DELIMITER } from "@beatsync/shared";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Get the oldest client in a room (first to join based on joinedAt timestamp)
 */
export function getOldestClient(clients: ClientDataType[]): ClientDataType {
  if (!clients || clients.length === 0) {
    throw new Error("No clients provided");
  }

  return [...clients].sort((a, b) => a.joinedAt - b.joinedAt)[0];
}

/**
 * Format time in seconds to MM:SS format
 */
export function formatTime(seconds: number): string {
  if (!seconds || isNaN(seconds)) return "00:00";

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = Math.floor(seconds % 60);

  return `${minutes.toString().padStart(2, "0")}:${remainingSeconds.toString().padStart(2, "0")}`;
}

export const trimFileName = (fileName: string) => {
  // Remove file extensions like .mp3, .wav, etc.
  return fileName.replace(/\.[^/.]+$/, "");
};

/** "Artist - Title", the way most songs are named. No artist if the name isn't written like that. */
export const splitSongName = (name: string) => {
  const [artist, ...title] = name.split(" - ");
  return artist.trim() && title.join().trim()
    ? { artist: artist.trim(), title: title.join(" - ").trim() }
    : { title: name };
};

export const extractFileNameFromUrl = (url: string) => {
  if (getYouTubeId(url)) return decodeURIComponent(new URL(url).hash.slice(1)) || "YouTube song";

  // Get everything after the last slash
  const parts = url.split("/");
  if (parts.length > 1) {
    const encodedFileName = parts[parts.length - 1];

    // Decode the URL-encoded filename to get the original characters
    const fullFileName = decodeURIComponent(encodedFileName);

    // Extract the original filename by splitting on the delimiter
    // Format: originalName___timestamp.extension
    const delimiterIndex = fullFileName.indexOf(R2_AUDIO_FILE_NAME_DELIMITER);
    if (delimiterIndex !== -1) {
      // Get the original name before the delimiter
      return fullFileName.substring(0, delimiterIndex);
    }

    // Fallback to trimming extension if no delimiter found (default files will be like this)
    return trimFileName(fullFileName);
  }

  throw new Error(`Invalid URL: ${url}`);
};

/** The song that was added or moved between two versions of the queue. Two neighbours swapping counts as the lower one moving up. */
export const findChangedSong = (before: string[], after: string[]): string | undefined => {
  const known = new Set(before);
  const added = after.find((url) => !known.has(url));
  if (added || before.length !== after.length) return added;

  const i = after.findIndex((url, index) => url !== before[index]);
  if (i === -1) return undefined;
  const movedDown = after[i] === before[i + 1] && after[i + 1] !== before[i];
  return movedDown ? before[i] : after[i];
};
