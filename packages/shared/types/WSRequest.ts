import { z } from "zod";
import { CHAT_CONSTANTS, LOW_PASS_CONSTANTS, MAX_SAVED_SONGS, MAX_USERNAME_LENGTH, REACTIONS } from "../constants";
import { AudioSourceSchema, PositionSchema } from "./basic";

// ROOM EVENTS
export const LocationSchema = z.object({
  flagEmoji: z.string(),
  flagSvgURL: z.string(),
  city: z.string(),
  country: z.string(),
  region: z.string(),
  countryCode: z.string(),
});

export const ClientActionEnum = z.enum([
  "PLAY",
  "PAUSE",
  "NTP_REQUEST",
  "START_SPATIAL_AUDIO",
  "STOP_SPATIAL_AUDIO",
  "REORDER_CLIENT",
  "SET_LISTENING_SOURCE",
  "MOVE_CLIENT",
  "SYNC", // Client joins late, requests sync
  "SET_ADMIN", // Set admin status
  "SET_PLAYBACK_CONTROLS", // Set playback controls
  "SEND_IP", // Send IP to server
  "LOAD_DEFAULT_TRACKS", // Load default tracks into empty queue
  "DELETE_AUDIO_SOURCES", // Delete audio sources from the room queue (non-default only)
  "SEARCH_MUSIC", // Search for music
  "STREAM_MUSIC", // Stream music
  "ADD_YOUTUBE_SONG", // Add a YouTube or YouTube Music song to the queue, or ask an admin for it in the chat
  "ADD_SONG_BY_NAME", // The same for a song known only by name, which YouTube is searched for
  "ADD_YOUTUBE_PLAYLIST", // Add every playable song of a YouTube playlist to the queue
  "ADD_SAVED_SONGS", // Add a queue saved on this device
  "LIKE_SONG", // Like a waiting song, or take the like back
  "REACT", // Float an emoji up on every screen
  "SET_SLEEP_TIMER", // Pause the music after some minutes
  "SET_GLOBAL_VOLUME", // Set global volume for all clients
  "SEND_CHAT_MESSAGE", // Send a chat message,
  "AUDIO_SOURCE_LOADED", // Audio source loaded in response to a LOAD_AUDIO_SOURCE request
  "REORDER_AUDIO_SOURCES", // Reorder audio sources in the room queue
  "SET_METRONOME", // Toggle metronome on/off for all clients
  "SET_LOW_PASS_FREQ", // Set low-pass filter cutoff frequency
  "LIVENESS_PONG", // Liveness reply to a server LIVENESS_PING
  "SET_MUTED", // An admin mutes or unmutes someone in the voice call
  "SET_USERNAME", // Change your own name in the room
  "SET_LIVE_AUDIO", // Admin starts or stops sharing their computer's sound (sound itself is sent as binary frames)
  "SET_IN_CALL", // Turn your microphone on or off in the voice call (voices are sent as binary frames too)
]);

export const NTPRequestPacketSchema = z.object({
  type: z.literal(ClientActionEnum.enum.NTP_REQUEST),
  t0: z.number(), // Client send timestamp
  t1: z.number().optional(), // Server receive timestamp (will be set by the server)
  clientRTT: z.number().optional(), // Client's current RTT estimate in ms
  clientCompensationMs: z.number().optional(), // Total local compensation (outputLatency + nudge) the client subtracts from wait time
  clientNudgeMs: z.number().optional(), // Manual timing nudge set by the user (persisted per-client)
  probeGroupId: z.number(), // Coded probes (Huygens): shared ID for both probes in a pair
  probeGroupIndex: z.union([z.literal(0), z.literal(1)]), // Coded probes: 0 = first probe, 1 = second probe
});

export const PlayActionSchema = z.object({
  type: z.literal(ClientActionEnum.enum.PLAY),
  trackTimeSeconds: z.number(),
  audioSource: z.string(),
});

export const PauseActionSchema = z.object({
  type: z.literal(ClientActionEnum.enum.PAUSE),
  audioSource: z.string(),
  trackTimeSeconds: z.number(),
});

const StartSpatialAudioSchema = z.object({
  type: z.literal(ClientActionEnum.enum.START_SPATIAL_AUDIO),
});

const StopSpatialAudioSchema = z.object({
  type: z.literal(ClientActionEnum.enum.STOP_SPATIAL_AUDIO),
});

const ReorderClientSchema = z.object({
  type: z.literal(ClientActionEnum.enum.REORDER_CLIENT),
  clientId: z.string(),
});

const SetListeningSourceSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_LISTENING_SOURCE),
  x: z.number(),
  y: z.number(),
});

const MoveClientSchema = z.object({
  type: z.literal(ClientActionEnum.enum.MOVE_CLIENT),
  clientId: z.string(),
  position: PositionSchema,
});
export type MoveClientType = z.infer<typeof MoveClientSchema>;

const ClientRequestSyncSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SYNC),
});
export type ClientRequestSyncType = z.infer<typeof ClientRequestSyncSchema>;

const LoadDefaultTracksSchema = z.object({
  type: z.literal(ClientActionEnum.enum.LOAD_DEFAULT_TRACKS),
});

const DeleteAudioSourcesSchema = z.object({
  type: z.literal(ClientActionEnum.enum.DELETE_AUDIO_SOURCES),
  urls: z.array(z.string()).min(1),
});

const SetAdminSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_ADMIN),
  clientId: z.string(), // The client to set admin status for
  isAdmin: z.boolean(), // The new admin status
});

export const PlaybackControlsPermissionsEnum = z.enum(["ADMIN_ONLY", "EVERYONE"]);
export type PlaybackControlsPermissionsType = z.infer<typeof PlaybackControlsPermissionsEnum>;

export const SetPlaybackControlsSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_PLAYBACK_CONTROLS),
  permissions: PlaybackControlsPermissionsEnum,
});

export const SendLocationSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SEND_IP),
  location: LocationSchema,
});

/** Someone's own Google sign-in, for asking YouTube. Used for that one request, never stored or logged. */
export const GoogleTokenSchema = z
  .string()
  .max(4096)
  .regex(/^[\w.~+/=-]+$/);

export const SearchMusicSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SEARCH_MUSIC),
  query: z.string(),
});

export const StreamMusicSchema = z.object({
  type: z.literal(ClientActionEnum.enum.STREAM_MUSIC),
  trackId: z.number(),
  trackName: z.string().optional(),
});

export const AddYouTubeSongSchema = z.object({
  type: z.literal(ClientActionEnum.enum.ADD_YOUTUBE_SONG),
  videoId: z.string().regex(/^[\w-]{11}$/),
});

export const AddSongByNameSchema = z.object({
  type: z.literal(ClientActionEnum.enum.ADD_SONG_BY_NAME),
  name: z.string().trim().min(1).max(200),
});

export const AddYouTubePlaylistSchema = z.object({
  type: z.literal(ClientActionEnum.enum.ADD_YOUTUBE_PLAYLIST),
  playlistId: z.string().regex(/^[\w-]{2,64}$/),
  accessToken: GoogleTokenSchema.optional(), // only needed for private ones
});

export const AddSavedSongsSchema = z.object({
  type: z.literal(ClientActionEnum.enum.ADD_SAVED_SONGS),
  songs: z
    .array(z.object({ videoId: AddYouTubeSongSchema.shape.videoId, title: z.string().max(300) }))
    .min(1)
    .max(MAX_SAVED_SONGS),
});

export const LikeSongSchema = z.object({
  type: z.literal(ClientActionEnum.enum.LIKE_SONG),
  url: z.string(),
});

export const ReactSchema = z.object({
  type: z.literal(ClientActionEnum.enum.REACT),
  emoji: z.enum(REACTIONS),
});

export const SetSleepTimerSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_SLEEP_TIMER),
  minutes: z.number().positive().max(720).nullable(), // null turns it off
});

export const SuggestionsSchema = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .catch("US"),
  title: z.string().max(200).optional(), // of the song that suggestions should sound like
  videoId: AddYouTubeSongSchema.shape.videoId.optional(),
});

export const SetGlobalVolumeSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_GLOBAL_VOLUME),
  volume: z.number().min(0).max(1), // 0-1 range
});

export const SendChatMessageSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SEND_CHAT_MESSAGE),
  text: z.string().max(CHAT_CONSTANTS.MAX_MESSAGE_LENGTH),
  songUrl: z.string().optional(), // A song in the queue, to ask an admin to play it
});

export const AudioSourceLoadedSchema = z.object({
  type: z.literal(ClientActionEnum.enum.AUDIO_SOURCE_LOADED),
  source: AudioSourceSchema,
});

export const ReorderAudioSourcesSchema = z.object({
  type: z.literal(ClientActionEnum.enum.REORDER_AUDIO_SOURCES),
  reorderedAudioSources: z.array(AudioSourceSchema).min(1),
});

export const SetMetronomeSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_METRONOME),
  enabled: z.boolean(),
});

export const SetLowPassFreqSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_LOW_PASS_FREQ),
  freq: z.number().min(LOW_PASS_CONSTANTS.MIN_FREQ).max(LOW_PASS_CONSTANTS.MAX_FREQ),
});

export const LivenessPongSchema = z.object({
  type: z.literal(ClientActionEnum.enum.LIVENESS_PONG),
});

export const SetUsernameSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_USERNAME),
  username: z.string().trim().min(1).max(MAX_USERNAME_LENGTH),
});

export const SetLiveAudioSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_LIVE_AUDIO),
  active: z.boolean(),
});

/** People who can have their microphone on at once. Every voice is sent to every device. */
export const MAX_CALLERS = 10;

export const SetMutedSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_MUTED),
  clientId: z.string(),
  isMuted: z.boolean(),
});

export const SetInCallSchema = z.object({
  type: z.literal(ClientActionEnum.enum.SET_IN_CALL),
  active: z.boolean(),
});

export const WSRequestSchema = z.discriminatedUnion("type", [
  PlayActionSchema,
  PauseActionSchema,
  NTPRequestPacketSchema,
  StartSpatialAudioSchema,
  StopSpatialAudioSchema,
  ReorderClientSchema,
  SetListeningSourceSchema,
  MoveClientSchema,
  ClientRequestSyncSchema,
  SetAdminSchema,
  SetPlaybackControlsSchema,
  SendLocationSchema,
  LoadDefaultTracksSchema,
  DeleteAudioSourcesSchema,
  SearchMusicSchema,
  StreamMusicSchema,
  AddYouTubeSongSchema,
  AddSongByNameSchema,
  AddYouTubePlaylistSchema,
  AddSavedSongsSchema,
  LikeSongSchema,
  ReactSchema,
  SetSleepTimerSchema,
  SetGlobalVolumeSchema,
  SendChatMessageSchema,
  AudioSourceLoadedSchema,
  ReorderAudioSourcesSchema,
  SetMetronomeSchema,
  SetLowPassFreqSchema,
  LivenessPongSchema,
  SetLiveAudioSchema,
  SetInCallSchema,
  SetMutedSchema,
  SetUsernameSchema,
]);
export type WSRequestType = z.infer<typeof WSRequestSchema>;
export type PlayActionType = z.infer<typeof PlayActionSchema>;
export type PauseActionType = z.infer<typeof PauseActionSchema>;
export type ReorderClientType = z.infer<typeof ReorderClientSchema>;
export type SetListeningSourceType = z.infer<typeof SetListeningSourceSchema>;
export type ReorderAudioSourcesType = z.infer<typeof ReorderAudioSourcesSchema>;

// Mapped type to access request types by their type field
export type ExtractWSRequestFrom = {
  [K in WSRequestType["type"]]: Extract<WSRequestType, { type: K }>;
};
