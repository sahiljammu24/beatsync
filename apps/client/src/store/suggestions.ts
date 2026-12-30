import { findChangedSong } from "@/lib/utils";
import { type AudioSourceState, useGlobalStore } from "@/store/global";
import { getYouTubeId } from "@beatsync/shared";
import { create } from "zustand";

/** The YouTube song that suggestions sound like: the one last played, added or moved. */
export const useSuggestionStore = create<{ url?: string }>(() => ({}));

const toUrls = (songs: AudioSourceState[]) => songs.map((song) => song.source.url);

useGlobalStore.subscribe((state, previous) => {
  if (state.audioSources.length === 0) {
    if (previous.audioSources.length > 0) useSuggestionStore.setState({ url: undefined });
    return;
  }
  const url =
    state.selectedAudioUrl !== previous.selectedAudioUrl
      ? state.selectedAudioUrl
      : state.audioSources !== previous.audioSources &&
        findChangedSong(toUrls(previous.audioSources), toUrls(state.audioSources));
  if (url && getYouTubeId(url)) useSuggestionStore.setState({ url });
});
