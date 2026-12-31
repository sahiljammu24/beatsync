import { calculateScheduleTimeMs, DEFAULT_CLIENT_RTT_MS } from "@/config";
import { IS_DEMO_MODE } from "@/demo";
import { deleteObjectsWithPrefix } from "@/lib/r2";
import { ChatManager } from "@/managers/ChatManager";
import { calculateGainFromDistanceToSource } from "@/spatial";
import { debounce } from "@/utils/debounce";
import { sendBroadcast, sendUnicast } from "@/utils/responses";
import { positionClientsInCircle } from "@/utils/spatial";
import type { BunServer, WSData } from "@/utils/websocket";
import type {
  AudioSourceType,
  ChatMessageType,
  ClientDataType,
  DiscoveryRoomType,
  PauseActionType,
  PlayActionType,
  PlaybackControlsPermissionsEnum,
  PlaybackControlsPermissionsType,
  PositionType,
  RoomType,
  WSBroadcastType,
} from "@beatsync/shared";
import {
  ChatMessageSchema,
  ClientDataSchema,
  epochNow,
  getYouTubeId,
  LOW_PASS_CONSTANTS,
  MAX_CALLERS,
  NTP_CONSTANTS,
} from "@beatsync/shared";
import { AudioSourceSchema, GRID } from "@beatsync/shared/types/basic";
import type { SendLocationSchema } from "@beatsync/shared/types/WSRequest";
import type { ServerWebSocket } from "bun";
import { z } from "zod";

interface RoomData {
  audioSources: AudioSourceType[];
  clients: ClientDataType[];
  roomId: string;
  intervalId?: NodeJS.Timeout;
  listeningSource: PositionType;
  playbackControlsPermissions: PlaybackControlsPermissionsType;
  globalVolume: number; // Master volume multiplier (0-1)
  lowPassFreq: number; // Low-pass filter cutoff frequency (20-20000 Hz)
}

export const ClientCacheBackupSchema = z.record(z.string(), z.object({ isAdmin: z.boolean() }));

const RoomPlaybackStateSchema = z.object({
  type: z.enum(["playing", "paused"]),
  audioSource: z.string(), // URL of the audio source
  serverTimeToExecute: z.number(), // When playback started/paused (server time)
  trackPositionSeconds: z.number(), // Position in track when started/paused (seconds)
});
type RoomPlaybackState = z.infer<typeof RoomPlaybackStateSchema>;

const RoomBackupSchema = z.object({
  clientDatas: z.array(ClientDataSchema),
  audioSources: z.array(AudioSourceSchema),
  globalVolume: z.number().min(0).max(1).default(1.0),
  lowPassFreq: z
    .number()
    .min(LOW_PASS_CONSTANTS.MIN_FREQ)
    .max(LOW_PASS_CONSTANTS.MAX_FREQ)
    .default(LOW_PASS_CONSTANTS.MAX_FREQ),
  playbackState: RoomPlaybackStateSchema,
  chat: z
    .object({
      messages: z.array(ChatMessageSchema),
      nextMessageId: z.number(),
    })
    .optional(),
});
export type RoomBackupType = z.infer<typeof RoomBackupSchema>;

export const ServerBackupSchema = z.object({
  timestamp: z.number(),
  data: z.object({
    rooms: z.record(z.string(), RoomBackupSchema),
  }),
});
export type ServerBackupType = z.infer<typeof ServerBackupSchema>;

// Default/initial playback state for rooms
const INITIAL_PLAYBACK_STATE: RoomPlaybackState = {
  type: "paused",
  audioSource: "",
  serverTimeToExecute: 0,
  trackPositionSeconds: 0,
};

interface PendingPlayState {
  clientsLoaded: Set<string>;
  timeout: NodeJS.Timeout;
  playAction: PlayActionType;
  initiatorClientId: string;
  server: BunServer;
}

/**
 * RoomManager handles all operations for a single room.
 * Each room has its own instance of RoomManager.
 */
export class RoomManager {
  private static readonly AUDIO_LOAD_TIMEOUT_MS = 3000; // 3 seconds max wait for audio loading
  // Liveness policy. NTP recency can't be used for liveness: backgrounded tabs have
  // throttled timers (no NTP) but still run message handlers, so they can answer PINGs.
  static readonly LIVENESS_PING_AFTER_MS = 15_000; // silent this long -> send PING
  static readonly LIVENESS_REAP_AFTER_MS = 60_000; // silent this long -> dead, disconnect

  private clientData = new Map<string, ClientDataType>(); // map of clientId -> client data
  private wsConnections = new Map<string, ServerWebSocket<WSData>>(); // map of clientId -> ws
  private audioSources: AudioSourceType[] = [];
  private listeningSource: PositionType = {
    x: GRID.ORIGIN_X,
    y: GRID.ORIGIN_Y,
  };
  private intervalId?: NodeJS.Timeout;
  private cleanupTimer?: NodeJS.Timeout;
  private pendingClientChangeCb?: () => void;
  private readonly debouncedClientChange = debounce(() => {
    this.pendingClientChangeCb?.();
  }, 500);
  private readonly debouncedAudioReady = debounce(() => this.flushAudioReadyBroadcast(), 200);
  private heartbeatCheckInterval?: NodeJS.Timeout;
  private onClientCountChange?: () => void;
  private onBecameEmpty?: () => void;
  private playbackState: RoomPlaybackState = INITIAL_PLAYBACK_STATE;
  private playbackControlsPermissions: PlaybackControlsPermissionsType = "ADMIN_ONLY";
  private globalVolume = 1.0;
  private lowPassFreq: number = LOW_PASS_CONSTANTS.MAX_FREQ; // Default bypassed (full spectrum)
  private isMetronomeEnabled = false;
  private liveStreamerId: string | null = null;
  private callers = new Map<string, number>(); // clientId to voiceId
  private nextVoiceId = 1;
  private mutedIds = new Set<string>(); // kept when someone leaves, so coming back does not unmute them
  private sleepTimer?: { endsAt: number; timeout: NodeJS.Timeout };
  // Map of trackId to job status
  private activeStreamJobs = new Map<string, { status: string }>();
  private chatManager: ChatManager;
  private serverRef?: BunServer;

  // Audio loading state for synchronized playback
  private pendingPlay?: PendingPlayState;
  private demoAudioReadyClients = new Set<string>();
  constructor(
    private readonly roomId: string,
    onClientCountChange?: () => void, // To update the global # of clients active
    onBecameEmpty?: () => void // To schedule room cleanup when the reaper removes the last client
  ) {
    this.onClientCountChange = onClientCountChange;
    this.onBecameEmpty = onBecameEmpty;
    this.chatManager = new ChatManager({ roomId });
    if (IS_DEMO_MODE) {
      this.globalVolume = 0.8;
    }
  }

  /**
   * Get the room ID
   */
  getRoomId(): string {
    return this.roomId;
  }

  clearAudioLoadingState(): void {
    if (!this.pendingPlay) return;
    // Clear the timeout
    if (this.pendingPlay.timeout) {
      clearTimeout(this.pendingPlay.timeout);
    }

    // Clear the pending play
    this.pendingPlay = undefined;
  }

  /**
   * Initiate audio source loading for all clients before playback
   */
  initiateAudioSourceLoad(playAction: PlayActionType, initiatorClientId: string, server: BunServer): void {
    // Clear any existing loading state
    this.clearAudioLoadingState();

    // Find the audio source to load
    const audioSource = this.audioSources.find((source) => source.url === playAction.audioSource);

    if (!audioSource) {
      console.warn(`Cannot load non-existent audio source: ${playAction.audioSource}`);
      return;
    }

    // Set up timeout to execute play even if some clients don't respond
    const timeout = setTimeout(() => {
      console.log(`Audio loading timeout reached after ${RoomManager.AUDIO_LOAD_TIMEOUT_MS}ms. Proceeding with play.`);
      this.executeScheduledPlay(server);
    }, RoomManager.AUDIO_LOAD_TIMEOUT_MS);

    // Store pending play state
    this.pendingPlay = {
      // A YouTube song has to load on the device that pressed play as well
      clientsLoaded: new Set(getYouTubeId(audioSource.url) ? [] : [initiatorClientId]),
      timeout,
      playAction,
      initiatorClientId,
      server,
    };

    // Broadcast LOAD_AUDIO_SOURCE to all clients
    sendBroadcast({
      server,
      roomId: this.roomId,
      message: {
        type: "ROOM_EVENT",
        event: {
          type: "LOAD_AUDIO_SOURCE",
          audioSourceToPlay: audioSource,
        },
      },
    });

    console.log(`Initiated audio loading for ${audioSource.url} in room ${this.roomId}`);
  }

  allClientsLoadedPendingSource(): boolean {
    if (!this.pendingPlay) {
      console.warn(`Room ${this.roomId}: No pending play state found`);
      return false;
    }

    const clientCount = this.getClients().length;
    // Don't start playback if there are no clients
    if (clientCount === 0) {
      return false;
    }

    return this.pendingPlay.clientsLoaded.size === clientCount;
  }

  /**
   * Process when a client reports they've loaded the audio source
   */
  processClientLoadedAudioSource(clientId: string, server: BunServer): void {
    if (IS_DEMO_MODE) {
      this.serverRef = server;
      this.demoAudioReadyClients.add(clientId);
      this.debouncedAudioReady();
      return;
    }

    if (!this.pendingPlay) {
      console.warn(
        `Room ${this.roomId}: Client ${clientId} reported audio source loaded, but no pending play state found`
      );
      return;
    }

    // Add client to loaded set
    this.pendingPlay.clientsLoaded.add(clientId);

    const loadedCount = this.pendingPlay.clientsLoaded.size;
    const totalCount = this.getClients().length;
    console.log(`Room ${this.roomId}: ${loadedCount}/${totalCount} clients loaded audio`);

    // Check if all active clients have loaded
    if (this.allClientsLoadedPendingSource()) {
      console.log(`Room ${this.roomId}: All clients loaded. Starting playback.`);
      this.executeScheduledPlay(server);
    }
  }

  getDemoAudioReadyCount(): number {
    return this.demoAudioReadyClients.size;
  }

  /**
   * Execute the scheduled play after audio loading is complete
   * Could be called by either the timeout or explicitly because all clients loaded
   */
  private executeScheduledPlay(server: BunServer): void {
    if (!this.pendingPlay) {
      return;
    }

    const { playAction } = this.pendingPlay;
    this.clearAudioLoadingState();
    this.broadcastPlay(playAction, server);
  }

  /**
   * Skip audio loading coordination and broadcast play immediately.
   * Used in demo mode where audio is pre-cached on clients.
   */
  executeImmediatePlay(playAction: PlayActionType, server: BunServer): void {
    this.broadcastPlay(playAction, server);
  }

  private broadcastPlay(playAction: PlayActionType, server: BunServer): void {
    const serverTimeToExecute = this.getScheduledExecutionTime();
    const success = this.updatePlaybackSchedulePlay(playAction, serverTimeToExecute);

    if (success) {
      sendBroadcast({
        server,
        roomId: this.roomId,
        message: {
          type: "SCHEDULED_ACTION",
          scheduledAction: playAction,
          serverTimeToExecute,
        },
      });
      console.log(`Scheduled play for ${playAction.audioSource} in room ${this.roomId}`);
      this.moveLikedAfterCurrent(server);
    } else {
      console.warn(`Failed to execute play - track may have been removed: ${playAction.audioSource}`);
    }
  }

  getAudioSources(): AudioSourceType[] {
    return this.audioSources;
  }

  getPlaybackControlsPermissions(): PlaybackControlsPermissionsType {
    return this.playbackControlsPermissions;
  }

  getPlaybackState(): RoomPlaybackState {
    return this.playbackState;
  }

  /**
   * Add a client to the room
   */
  addClient(ws: ServerWebSocket<WSData>): void {
    // Cancel any pending cleanup since room is active again
    this.cancelCleanup();

    const { username, clientId } = ws.data;
    this.callers.delete(clientId); // a new page starts with its microphone off

    // Check if this client has cached data from a previous connection
    const clientData: ClientDataType = {
      joinedAt: Date.now(),
      username,
      clientId,
      isAdmin: false,
      isCreator: ws.data.isCreator,
      rtt: 0,
      compensationMs: 0,
      nudgeMs: 0,
      position: { x: GRID.ORIGIN_X, y: GRID.ORIGIN_Y - 25 }, // Initial position at center
      lastNtpResponse: Date.now(), // Initialize last NTP response time
      lastSeenAt: Date.now(), // Liveness: fresh on every (re)connection
      lastLivenessPingAt: 0,
    };

    const cachedClient = this.clientData.get(clientId);

    // Restore some specific fields.
    if (cachedClient) {
      clientData.location = cachedClient.location;
      if (!IS_DEMO_MODE) clientData.isAdmin = cachedClient.isAdmin;
      clientData.joinedAt = cachedClient.joinedAt;
      clientData.nudgeMs = cachedClient.nudgeMs;
    }

    // In demo mode, only the admin secret grants admin. Otherwise, first client gets admin.
    if (!IS_DEMO_MODE && this.wsConnections.size === 0) {
      clientData.isAdmin = true;
    }

    // If the client authenticated with the admin secret or is the creator, always grant admin
    if (ws.data.isAdmin || ws.data.isCreator) {
      clientData.isAdmin = true;
    }

    this.clientData.set(clientId, clientData);
    this.wsConnections.set(clientId, ws);

    positionClientsInCircle(this.getClients());

    // Idempotently start heartbeat checking
    this.startHeartbeatChecking();

    // Notify that client count changed
    this.onClientCountChange?.();
  }

  /**
   * Remove a client from the room
   */
  removeClient(clientId: string, ws?: ServerWebSocket<WSData>): void {
    // A superseded socket closing after the same client reconnected must not evict the live one
    if (ws && this.wsConnections.get(clientId) !== ws) return;

    // Only remove from wsConnections, keep clientData for rejoin scenarios
    this.wsConnections.delete(clientId);
    this.callers.delete(clientId);
    if (this.demoAudioReadyClients.delete(clientId)) {
      this.debouncedAudioReady();
    }

    const activeClients = this.getClients();
    // Reposition remaining clients if any
    if (activeClients.length > 0) {
      // Always check to ensure there is at least one admin
      positionClientsInCircle(activeClients);

      // Check if any admins remain after removing this client
      // In demo mode, skip auto-promotion — only the admin secret grants admin
      if (!IS_DEMO_MODE) {
        const remainingAdmins = activeClients.filter((client) => client.isAdmin);

        if (remainingAdmins.length === 0) {
          // Promote the most recently active client — promoting a backgrounded
          // lurker could leave a room where nobody present can control playback
          const newAdmin = activeClients.reduce((a, b) => (a.lastSeenAt >= b.lastSeenAt ? a : b));

          newAdmin.isAdmin = true;
          this.clientData.set(newAdmin.clientId, newAdmin);
          console.log(
            `✨ Automatically promoted ${newAdmin.username} (${newAdmin.clientId}) to admin in room ${this.roomId}`
          );
        }
      }
    } else {
      // Stop heartbeat checking if no clients remain
      this.stopHeartbeatChecking();
    }

    // Check if we were waiting for this client to load audio
    if (this.pendingPlay) {
      // Remove client from loaded set if they were there
      this.pendingPlay.clientsLoaded.delete(clientId);

      // Recheck if all remaining clients have loaded
      if (this.allClientsLoadedPendingSource()) {
        console.log(`Client left during loading. All remaining clients loaded. Starting playback.`);
        // Use the stored server reference
        this.executeScheduledPlay(this.pendingPlay.server);
      }
    }

    // Notify that client count changed
    this.onClientCountChange?.();
  }

  setAdmin({ targetClientId, isAdmin }: { targetClientId: string; isAdmin: boolean }): void {
    const client = this.clientData.get(targetClientId);
    if (!client) return;
    client.isAdmin = isAdmin;
    this.clientData.set(targetClientId, client);
    if (this.isMuted(targetClientId)) this.callers.delete(targetClientId); // only being an admin let them talk
  }

  setUsername(clientId: string, username: string): void {
    const client = this.clientData.get(clientId);
    if (client) client.username = username;
  }

  setPlaybackControls(permissions: z.infer<typeof PlaybackControlsPermissionsEnum>): void {
    this.playbackControlsPermissions = permissions;
  }

  /**
   * Add songs right after the current one, or on top when there is none.
   * Pass a list in one call to keep its order.
   */
  addAudioSource(...added: AudioSourceType[]): AudioSourceType[] {
    const current = this.audioSources.findIndex((source) => source.url === this.playbackState.audioSource);
    this.audioSources.splice(current + 1, 0, ...added);
    return this.audioSources;
  }

  /** Likes a waiting song, or takes the like back. False if it isn't waiting. */
  toggleLike(url: string, clientId: string): boolean {
    const song = this.audioSources.find((source) => source.url === url);
    if (!song || url === this.playbackState.audioSource) return false;
    const likes = song.likes ?? [];
    song.likes = likes.includes(clientId) ? likes.filter((id) => id !== clientId) : [...likes, clientId];
    this.sortLiked();
    return true;
  }

  /** Liked songs wait right after the current one, most liked first. */
  private sortLiked(): void {
    const countLikes = (source: AudioSourceType) => source.likes?.length ?? 0;
    const isWaiting = (source: AudioSourceType) =>
      source.url !== this.playbackState.audioSource && countLikes(source) > 0;
    const liked = this.audioSources.filter(isWaiting).sort((a, b) => countLikes(b) - countLikes(a));
    this.audioSources = this.audioSources.filter((source) => !isWaiting(source));
    this.addAudioSource(...liked);
  }

  /** A song that starts has had its turn, and the other liked ones follow it wherever it is in the queue. */
  private moveLikedAfterCurrent(server: BunServer): void {
    if (!this.audioSources.some((source) => source.likes?.length)) return;
    const current = this.audioSources.find((source) => source.url === this.playbackState.audioSource);
    if (current) delete current.likes;
    this.sortLiked();
    sendBroadcast({
      server,
      roomId: this.roomId,
      message: { type: "ROOM_EVENT", event: { type: "SET_AUDIO_SOURCES", sources: this.audioSources } },
    });
  }

  // Set all audio sources (used in backup restoration)
  setAudioSources(sources: AudioSourceType[]): AudioSourceType[] {
    this.audioSources = sources;
    return this.audioSources;
  }

  removeAudioSources(urls: string[]): {
    updated: AudioSourceType[];
    removedCurrent: boolean;
    removedUrl?: string;
  } {
    const before = this.audioSources.length;
    const urlSet = new Set(urls);

    // Check if current playback url is being removed
    const removingCurrent = this.playbackState.type === "playing" && urlSet.has(this.playbackState.audioSource);

    const removedUrl = removingCurrent ? this.playbackState.audioSource : undefined;

    this.audioSources = this.audioSources.filter((s) => !urlSet.has(s.url));

    // Reset playback state if we removed the currently playing track
    if (removingCurrent) {
      console.log(`Room ${this.roomId}: Currently playing track was removed. Resetting playback state.`);
      this.playbackState = INITIAL_PLAYBACK_STATE;
    }

    const after = this.audioSources.length;
    if (before !== after) {
      console.log(`Removed ${before - after} sources from room ${this.roomId}: `);
    }
    return {
      updated: this.audioSources,
      removedCurrent: removingCurrent,
      removedUrl,
    };
  }

  /**
   * Get all clients in the room
   */
  getClients(): ClientDataType[] {
    // Only return clients that have an active WebSocket connection
    return Array.from(this.clientData.values()).filter((client) => this.wsConnections.has(client.clientId));
  }

  /**
   * Check if the room has any active clients.
   * Open sockets are trusted because the liveness reaper verifies them with
   * ping/pong and removes dead ones — NTP recency must NOT be used here, since
   * backgrounded tabs have throttled timers (no NTP) but are still connected members.
   */
  hasActiveConnections(): boolean {
    return this.wsConnections.size > 0;
  }

  /**
   * Record that a client sent us any message (NTP, PONG, chat, ...).
   * Drives the liveness reaper: clients silent past the ping threshold get a
   * PING, and clients silent past the reap threshold are disconnected.
   */
  markClientSeen(clientId: string): void {
    const client = this.clientData.get(clientId);
    if (client) client.lastSeenAt = Date.now();
  }

  /**
   * Get the room state
   */
  getState(): RoomData {
    return {
      audioSources: this.audioSources,
      clients: this.getClients(),
      roomId: this.roomId,
      intervalId: this.intervalId,
      listeningSource: this.listeningSource,
      playbackControlsPermissions: this.playbackControlsPermissions,
      globalVolume: this.globalVolume,
      lowPassFreq: this.lowPassFreq,
    };
  }

  /**
   * Get room statistics
   */
  getStats(): RoomType {
    return {
      roomId: this.roomId,
      clientCount: this.getClients().length,
      audioSourceCount: this.audioSources.length,
      hasSpatialAudio: !!this.intervalId,
    };
  }

  getNumClients(): number {
    return this.getClients().length;
  }

  /**
   * Stream job management methods
   * Idempotently adds a stream job for a track if not already active.
   */
  addStreamJob(trackId: string): void {
    this.activeStreamJobs.set(trackId, { status: "active" });
  }

  removeStreamJob(trackId: string): void {
    this.activeStreamJobs.delete(trackId);
  }

  hasActiveStreamJob(trackId: string): boolean {
    return this.activeStreamJobs.has(trackId);
  }

  getActiveStreamJobCount(): number {
    return this.activeStreamJobs.size;
  }

  /**
   * Add a chat message to the room
   */
  addChatMessage({
    clientId,
    text,
    videoId,
    songUrl,
  }: {
    clientId: string;
    text: string;
    videoId?: string;
    songUrl?: string;
  }): ChatMessageType {
    const client = this.clientData.get(clientId);
    if (!client) {
      throw new Error(`Client ${clientId} not found in room ${this.roomId}`);
    }

    return this.chatManager.addMessage({ client, text, videoId, songUrl });
  }

  /**
   * Get chat history
   */
  getFullChatHistory(): ChatMessageType[] {
    return this.chatManager.getFullHistory();
  }

  /**
   * Get the newest message ID
   */
  getNewestChatId(): number {
    return this.chatManager.getNewestId();
  }

  /**
   * Get the maximum RTT among all connected clients
   */
  getMaxClientRTT(): number {
    const activeClients = this.getClients();
    if (activeClients.length === 0) return DEFAULT_CLIENT_RTT_MS; // Default RTT if no clients

    let maxRTT = DEFAULT_CLIENT_RTT_MS; // Minimum default RTT
    for (const client of activeClients) {
      if (client.rtt > maxRTT) {
        maxRTT = client.rtt;
      }
    }

    return maxRTT;
  }

  /**
   * Get the maximum client compensation (outputLatency + nudge) among all connected clients
   */
  getMaxClientCompensation(): number {
    const activeClients = this.getClients();
    let maxCompensation = 0;
    for (const client of activeClients) {
      if (client.compensationMs > maxCompensation) {
        maxCompensation = client.compensationMs;
      }
    }
    return maxCompensation;
  }

  /**
   * Get the scheduled execution time based on dynamic RTT + max client compensation.
   * The scheduling delay must be large enough for all clients to receive the message
   * AND apply their local compensation (outputLatency + nudge) without going negative.
   */
  getScheduledExecutionTime(opts: { extraOffsetMs: number } = { extraOffsetMs: 0 }): number {
    const maxRTT = this.getMaxClientRTT();
    const maxCompensation = this.getMaxClientCompensation();
    const baseDelayMs = calculateScheduleTimeMs(maxRTT);
    // Ensure enough headroom for the client with the largest local compensation
    const scheduleDelayMs = Math.max(baseDelayMs, maxCompensation + 200);
    console.log(
      `Scheduling with dynamic delay: ${scheduleDelayMs}ms (max RTT: ${maxRTT}ms, max compensation: ${maxCompensation}ms)`
    );
    return epochNow() + scheduleDelayMs + opts.extraOffsetMs;
  }

  /**
   * Receive an NTP request from a client
   */
  processNTPRequestFrom(data: {
    clientId: string;
    clientRTT?: number;
    clientCompensationMs?: number;
    clientNudgeMs?: number;
  }): void {
    const { clientId, clientRTT, clientCompensationMs, clientNudgeMs } = data;
    const client = this.clientData.get(clientId);
    if (!client) return;
    client.lastNtpResponse = Date.now();

    // Log first NTP probe per client (confirms probes are flowing)
    if (client.rtt === 0 && clientRTT !== undefined && clientRTT > 0) {
      console.log(
        `[NTP] First probe from ${client.username} (${clientId}) in room ${this.roomId} | RTT=${clientRTT.toFixed(1)}ms`
      );
    }

    // Update RTT if provided (using exponential moving average for smoothing)
    if (clientRTT !== undefined && clientRTT > 0) {
      const alpha = 0.2; // Smoothing factor
      client.rtt =
        client.rtt > 0
          ? client.rtt * (1 - alpha) + clientRTT * alpha // Exponential moving average
          : clientRTT; // First measurement
    }

    // Store client's total local compensation (outputLatency + nudge)
    if (clientCompensationMs !== undefined && clientCompensationMs > 0) {
      client.compensationMs = clientCompensationMs;
    }

    // Store client's manual nudge value (always update, including 0)
    if (clientNudgeMs !== undefined) {
      client.nudgeMs = clientNudgeMs;
    }

    this.clientData.set(clientId, client);
  }

  /**
   * Reorder clients, moving the specified client to the front
   */
  reorderClients(clientId: string, server: BunServer): ClientDataType[] {
    const clients = this.getClients();
    const clientIndex = clients.findIndex((client) => client.clientId === clientId);

    if (clientIndex === -1) return clients; // Client not found

    // Move the client to the front
    const [client] = clients.splice(clientIndex, 1);
    clients.unshift(client);

    // Update the clients map to maintain the new order
    this.clientData.clear();
    clients.forEach((client) => {
      this.clientData.set(client.clientId, client);
    });

    // Update client positions based on new order
    positionClientsInCircle(this.getClients());

    // Update gains
    this._calculateGainsAndBroadcast(server);

    return clients;
  }

  /**
   * Move a client to a new position
   */
  moveClient(clientId: string, position: PositionType, server: BunServer): void {
    const client = this.clientData.get(clientId);
    if (!client) return;

    client.position = position;
    this.clientData.set(clientId, client);

    // Update spatial audio config
    this._calculateGainsAndBroadcast(server);
  }

  /**
   * Update the listening source position
   */
  updateListeningSource(position: PositionType, server: BunServer): void {
    this.listeningSource = position;
    this._calculateGainsAndBroadcast(server);
  }

  /**
   * Set global volume for all clients
   */
  setGlobalVolume(volume: number, server: BunServer): void {
    this.globalVolume = Math.max(0, Math.min(1, volume)); // Clamp 0-1

    sendBroadcast({
      server,
      roomId: this.roomId,
      message: {
        type: "SCHEDULED_ACTION",
        serverTimeToExecute: epochNow(), // Execute ASAP
        scheduledAction: {
          type: "GLOBAL_VOLUME_CONFIG",
          volume: this.globalVolume,
          rampTime: 0.1,
        },
      },
    });
  }

  setLowPassFreq(freq: number, server: BunServer): void {
    this.lowPassFreq = Math.max(LOW_PASS_CONSTANTS.MIN_FREQ, Math.min(LOW_PASS_CONSTANTS.MAX_FREQ, freq));

    sendBroadcast({
      server,
      roomId: this.roomId,
      message: {
        type: "SCHEDULED_ACTION",
        serverTimeToExecute: epochNow(),
        scheduledAction: {
          type: "LOW_PASS_CONFIG",
          freq: this.lowPassFreq,
          rampTime: 0.05,
        },
      },
    });
  }

  setMetronome(enabled: boolean, server: BunServer): void {
    this.isMetronomeEnabled = enabled;

    sendBroadcast({
      server,
      roomId: this.roomId,
      message: {
        type: "SCHEDULED_ACTION",
        serverTimeToExecute: epochNow(),
        scheduledAction: {
          type: "METRONOME_CONFIG",
          enabled: this.isMetronomeEnabled,
        },
      },
    });
  }

  /** Who is sharing live sound. Someone who left no longer counts. */
  getLiveStreamerId(): string | null {
    return this.getClients().some((client) => client.clientId === this.liveStreamerId) ? this.liveStreamerId : null;
  }

  /** The first admin to start keeps the slot until they leave or any admin stops it. */
  setLiveAudio(clientId: string, active: boolean): void {
    this.liveStreamerId = active ? (this.getLiveStreamerId() ?? clientId) : null;
  }

  /** The number that marks someone's voice, if their microphone is on. */
  getVoiceId(clientId: string): number | undefined {
    return this.callers.get(clientId);
  }

  private isMuted(clientId: string): boolean {
    return this.mutedIds.has(clientId) && !this.clientData.get(clientId)?.isAdmin;
  }

  /** Anyone can join the voice call until it is full. */
  setInCall(clientId: string, active: boolean): void {
    if (!active) this.callers.delete(clientId);
    else if (this.isMuted(clientId)) return;
    else if (this.wsConnections.has(clientId) && !this.callers.has(clientId) && this.callers.size < MAX_CALLERS) {
      this.callers.set(clientId, this.nextVoiceId++);
    }
  }

  /** Ends someone's turn on the call. They can't come back until they are unmuted or become an admin. */
  setMuted(clientId: string, isMuted: boolean): void {
    if (!isMuted) this.mutedIds.delete(clientId);
    else if (this.clientData.has(clientId)) {
      this.mutedIds.add(clientId);
      this.callers.delete(clientId);
    }
  }

  getCallMessage(): WSBroadcastType {
    const callers = [...this.callers].map(([clientId, voiceId]) => ({ clientId, voiceId }));
    return { type: "ROOM_EVENT", event: { type: "CALL", callers, mutedIds: [...this.mutedIds] } };
  }

  broadcastCall(server: BunServer): void {
    sendBroadcast({ server, roomId: this.roomId, message: this.getCallMessage() });
  }

  getSleepTimerEnd(): number | null {
    return this.sleepTimer?.endsAt ?? null;
  }

  /**
   * Kept here rather than on a phone, which may be asleep by then. Null turns it off.
   * shortcut: a server restart forgets it, save it with the room backup if people miss it
   */
  setSleepTimer(minutes: number | null, server: BunServer): void {
    clearTimeout(this.sleepTimer?.timeout);
    const delayMs = (minutes ?? 0) * 60_000;
    this.sleepTimer =
      minutes === null
        ? undefined
        : { endsAt: epochNow() + delayMs, timeout: setTimeout(() => this.fallAsleep(server), delayMs) };
    this.broadcastSleepTimer(server);
  }

  private broadcastSleepTimer(server: BunServer): void {
    sendBroadcast({
      server,
      roomId: this.roomId,
      message: { type: "ROOM_EVENT", event: { type: "SLEEP_TIMER", endsAt: this.getSleepTimerEnd() } },
    });
  }

  private fallAsleep(server: BunServer): void {
    this.sleepTimer = undefined;
    this.broadcastSleepTimer(server);
    this.clearAudioLoadingState(); // a song about to start would play on

    if (this.liveStreamerId) {
      this.liveStreamerId = null;
      sendBroadcast({
        server,
        roomId: this.roomId,
        message: { type: "ROOM_EVENT", event: { type: "LIVE_AUDIO", clientId: null } },
      });
    }
    if (this.playbackState.type !== "playing") return;

    const serverTimeToExecute = this.getScheduledExecutionTime();
    const { audioSource, trackPositionSeconds, serverTimeToExecute: startedAt } = this.playbackState;
    const pause: PauseActionType = {
      type: "PAUSE",
      audioSource,
      trackTimeSeconds: trackPositionSeconds + (serverTimeToExecute - startedAt) / 1000,
    };
    this.updatePlaybackSchedulePause(pause, serverTimeToExecute);
    sendBroadcast({
      server,
      roomId: this.roomId,
      message: { type: "SCHEDULED_ACTION", scheduledAction: pause, serverTimeToExecute },
    });
  }

  getIsMetronomeEnabled(): boolean {
    return this.isMetronomeEnabled;
  }

  /**
   * Start spatial audio interval
   */
  startSpatialAudio(server: BunServer): void {
    // Don't start if already running
    if (this.intervalId) return;

    // Create a closure for the number of loops
    let loopCount = 0;

    const updateSpatialAudio = () => {
      const clients = this.getClients();
      console.log(`ROOM ${this.roomId} LOOP ${loopCount}: Connected clients: ${clients.length}`);
      if (clients.length === 0) return;

      // Calculate new position for listening source in a circle
      const radius = 25;
      const centerX = GRID.ORIGIN_X;
      const centerY = GRID.ORIGIN_Y;
      const angle = (loopCount * Math.PI) / 30; // Slow rotation

      const newX = centerX + radius * Math.cos(angle);
      const newY = centerY + radius * Math.sin(angle);

      // Update the listening source position
      this.listeningSource = { x: newX, y: newY };

      // Calculate gains for each client
      const gains = Object.fromEntries(
        clients.map((client) => {
          const spatialGain = calculateGainFromDistanceToSource({
            client: client.position,
            source: this.listeningSource,
          });

          // Send pure spatial gain - client will apply global volume
          return [
            client.clientId,
            {
              gain: spatialGain,
              rampTime: 0.25,
            },
          ];
        })
      );

      // Send the updated configuration to all clients
      const message: WSBroadcastType = {
        type: "SCHEDULED_ACTION",
        serverTimeToExecute: this.getScheduledExecutionTime(),
        scheduledAction: {
          type: "SPATIAL_CONFIG",
          listeningSource: this.listeningSource,
          gains,
        },
      };

      sendBroadcast({ server, roomId: this.roomId, message });
      loopCount++;
    };

    this.intervalId = setInterval(updateSpatialAudio, 100);
  }

  /**
   * Stop spatial audio interval
   */
  stopSpatialAudio(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = undefined;
    }
  }

  updatePlaybackSchedulePause(pauseSchema: PauseActionType, serverTimeToExecute: number): boolean {
    // Validate that the audio source exists in the room (if provided)
    // Pause can reference a track that might have been deleted, which is ok
    // But we should validate if the track is specified
    if (pauseSchema.audioSource) {
      const trackExists = this.audioSources.some((source) => source.url === pauseSchema.audioSource);

      if (!trackExists) {
        console.warn(`Room ${this.roomId}: Attempted to pause non-existent track: ${pauseSchema.audioSource}`);
        // For pause, we'll still update but with empty audioSource
        this.playbackState = {
          type: "paused",
          audioSource: "",
          trackPositionSeconds: 0,
          serverTimeToExecute: serverTimeToExecute,
        };
        return false;
      }
    }

    this.playbackState = {
      type: "paused",
      audioSource: pauseSchema.audioSource,
      trackPositionSeconds: pauseSchema.trackTimeSeconds,
      serverTimeToExecute: serverTimeToExecute,
    };
    return true;
  }

  updatePlaybackSchedulePlay(playSchema: PlayActionType, serverTimeToExecute: number): boolean {
    // Validate that the audio source exists in the room
    const trackExists = this.audioSources.some((source) => source.url === playSchema.audioSource);

    if (!trackExists) {
      console.warn(`Room ${this.roomId}: Attempted to play non-existent track: ${playSchema.audioSource}`);
      return false;
    }

    this.playbackState = {
      type: "playing",
      audioSource: playSchema.audioSource,
      trackPositionSeconds: playSchema.trackTimeSeconds,
      serverTimeToExecute: serverTimeToExecute,
    };
    return true;
  }

  syncClient(ws: ServerWebSocket<WSData>): void {
    // A client has joined late, and needs to sync with the room
    // Predict where the playback state will be after the dynamic scheduling delay
    // And make client play at that position then

    // Determine if we are currently playing or paused
    if (this.playbackState.type === "paused") {
      return; // Nothing to do - client will play on next scheduled action
    }

    const serverTimeWhenPlaybackStarted = this.playbackState.serverTimeToExecute;
    const trackPositionSecondsWhenPlaybackStarted = this.playbackState.trackPositionSeconds;
    const now = epochNow();

    // Use dynamic scheduling based on max client RTT
    const serverTimeToExecute = this.getScheduledExecutionTime({
      extraOffsetMs: 1500, // Another extra 1.5 seconds to sync
    });

    // Calculate how much time has elapsed since playback started
    const timeElapsedSincePlaybackStarted = now - serverTimeWhenPlaybackStarted;

    // Calculate how much time will have elapsed by the time the client responds
    // to the sync response
    const timeElapsedAtExecution = serverTimeToExecute - serverTimeWhenPlaybackStarted;

    // Convert to seconds and add to the starting position
    const resumeTrackTimeSeconds = trackPositionSecondsWhenPlaybackStarted + timeElapsedAtExecution / 1000;
    console.log(
      `Syncing late client: track started at ${trackPositionSecondsWhenPlaybackStarted.toFixed(2)}s, ` +
        `${(timeElapsedSincePlaybackStarted / 1000).toFixed(2)}s elapsed, ` +
        `will be at ${resumeTrackTimeSeconds.toFixed(2)}s when client starts`
    );

    sendUnicast({
      ws,
      message: {
        type: "SCHEDULED_ACTION",
        scheduledAction: {
          type: "PLAY",
          audioSource: this.playbackState.audioSource,
          trackTimeSeconds: resumeTrackTimeSeconds, // Use the calculated position
        },
        serverTimeToExecute: serverTimeToExecute,
      },
    });
  }

  processIP({
    ws,
    message: { location },
  }: {
    ws: ServerWebSocket<WSData>;
    message: z.infer<typeof SendLocationSchema>;
  }): void {
    const client = this.clientData.get(ws.data.clientId);
    if (!client) return;

    client.location = location;

    this.clientData.set(client.clientId, client);
  }

  getClient(clientId: string): ClientDataType | undefined {
    return this.clientData.get(clientId);
  }

  /**
   * Get the backup state for this room
   */
  createBackup(): RoomBackupType {
    return {
      clientDatas: Array.from(this.clientData.values()),
      audioSources: this.audioSources,
      globalVolume: this.globalVolume,
      lowPassFreq: this.lowPassFreq,
      playbackState: this.playbackState,
      chat: {
        messages: this.chatManager.getFullHistory(),
        nextMessageId: this.chatManager.getNextMessageId(),
      },
    };
  }

  /**
   * Schedule cleanup after a delay
   */
  scheduleCleanup(callback: () => Promise<void>, delayMs: number): void {
    // Cancel any existing timer
    this.cancelCleanup();

    // Schedule new cleanup after specified delay
    this.cleanupTimer = setTimeout(() => void callback(), delayMs);
    console.log(`⏱️ Scheduled cleanup for room ${this.roomId} in ${delayMs}ms`);
  }

  /**
   * Cancel pending cleanup
   */
  cancelCleanup(): void {
    if (this.cleanupTimer) {
      clearTimeout(this.cleanupTimer);
      this.cleanupTimer = undefined;
      console.log(`🚫 Cleanup timer cleared for room ${this.roomId}`);
    }
  }

  /** Debounce a CLIENT_CHANGE broadcast. Coalesces rapid joins/leaves into one callback. */
  scheduleClientChangeBroadcast(callback: () => void): void {
    this.pendingClientChangeCb = callback;
    this.debouncedClientChange();
  }

  clearClientChangeBroadcast(): void {
    this.debouncedClientChange.cancel();
    this.pendingClientChangeCb = undefined;
  }

  private flushAudioReadyBroadcast(): void {
    if (!this.serverRef) return;
    sendBroadcast({
      server: this.serverRef,
      roomId: this.roomId,
      message: { type: "DEMO_AUDIO_READY_COUNT", count: this.demoAudioReadyClients.size },
    });
  }

  /**
   * Clean up room resources (e.g., R2 storage)
   */
  async cleanup(): Promise<void> {
    console.log(`🧹 Starting room cleanup for room ${this.roomId}...`);

    // Stop any running intervals
    clearTimeout(this.sleepTimer?.timeout);
    this.stopSpatialAudio();
    this.stopHeartbeatChecking();

    if (!IS_DEMO_MODE) {
      try {
        const result = await deleteObjectsWithPrefix(`room-${this.roomId}`);
        console.log(`✅ Room ${this.roomId} objects deleted: ${result.deletedCount}`);
      } catch (error) {
        console.error(`❌ Room ${this.roomId} cleanup failed:`, error);
      }
    }
  }

  /**
   * Calculate gains and broadcast to all clients
   */
  private _calculateGainsAndBroadcast(server: BunServer): void {
    const clients = this.getClients();

    const gains = Object.fromEntries(
      clients.map((client) => {
        const spatialGain = calculateGainFromDistanceToSource({
          client: client.position,
          source: this.listeningSource,
        });

        // Send pure spatial gain - client will apply global volume
        return [
          client.clientId,
          {
            gain: spatialGain,
            rampTime: 0.25,
          },
        ];
      })
    );

    // Send the updated gains to all clients
    sendBroadcast({
      server,
      roomId: this.roomId,
      message: {
        type: "SCHEDULED_ACTION",
        serverTimeToExecute: epochNow() + 0,
        scheduledAction: {
          type: "SPATIAL_CONFIG",
          listeningSource: this.listeningSource,
          gains,
        },
      },
    });
  }

  /**
   * Start checking for stale client connections
   */
  private startHeartbeatChecking(): void {
    // Don't start if already running
    if (this.heartbeatCheckInterval) return;

    console.log(`💓 Starting heartbeat for room ${this.roomId}`);

    this.heartbeatCheckInterval = setInterval(() => {
      const now = Date.now();

      this.getClients().forEach((client) => {
        const { clientId } = client;
        const silentMs = now - client.lastSeenAt;
        if (silentMs <= RoomManager.LIVENESS_PING_AFTER_MS) return;

        const ws = this.wsConnections.get(clientId);
        if (!ws) {
          console.error(`❌ No WebSocket connection found for client ${clientId} in room ${this.roomId}`);
          this.removeClient(clientId);
          return;
        }

        try {
          if (silentMs > RoomManager.LIVENESS_REAP_AFTER_MS) {
            console.warn(`⚠️ Client ${clientId} in room ${this.roomId} unresponsive for ${silentMs}ms, disconnecting`);
            // terminate() hard-closes the socket without waiting for the peer. A graceful
            // close() never completes against a dead TCP peer (the close frame is never
            // acknowledged), which used to leak connections — and rooms — indefinitely.
            ws.terminate();
            // Remove immediately rather than relying on the close handler to fire;
            // removeClient is idempotent if the close handler also runs.
            this.removeClient(clientId);
          } else if (now - client.lastLivenessPingAt >= RoomManager.LIVENESS_PING_AFTER_MS) {
            // Quiet but not yet presumed dead: ask before kicking. Backgrounded tabs
            // can't run timers (no NTP) but their message handlers still answer PINGs.
            client.lastLivenessPingAt = now;
            sendUnicast({ ws, message: { type: "LIVENESS_PING" } });
          }
        } catch (error) {
          console.error(`Error closing WebSocket for client ${clientId}:`, error);
          this.removeClient(clientId);
        }
      });

      // Reaping bypasses handleClose's cleanup scheduling — make sure an empty room
      // still gets cleaned up.
      if (this.wsConnections.size === 0) {
        this.onBecameEmpty?.();
      }
    }, NTP_CONSTANTS.STEADY_STATE_INTERVAL_MS);
  }

  /**
   * Stop checking for stale client connections
   */
  private stopHeartbeatChecking(): void {
    if (this.heartbeatCheckInterval) {
      clearInterval(this.heartbeatCheckInterval);
      this.heartbeatCheckInterval = undefined;
      console.log(`💔 Stopped heartbeat checking for room ${this.roomId}`);
    }
  }

  // For active rooms display endpoint:
  serialize(): DiscoveryRoomType {
    return {
      roomId: this.roomId,
      clients: this.getClients(),
      audioSources: this.audioSources,
      playbackState: this.playbackState,
    };
  }

  restoreClientData(clientData: ClientDataType[]): void {
    clientData.forEach((client) => {
      this.clientData.set(client.clientId, client);
    });
  }

  restorePlaybackState(playbackState: RoomPlaybackState): void {
    this.playbackState = playbackState;
  }

  /**
   * Restore chat history from backup
   */
  restoreChatHistory(chat: { messages: ChatMessageType[]; nextMessageId: number }): void {
    if (chat.messages.length > 0) {
      this.chatManager.restoreMessages(chat.messages, chat.nextMessageId);
    }
  }

  reorderAudioSource(newOrder: AudioSourceType[]): void | Error {
    if (newOrder.length !== this.audioSources.length) {
      console.warn(`Attempted to reorder audio sources with mismatched length in room ${this.roomId}`);
      return new Error(`Mismatched audio sources length`);
    }

    // Only the order comes from the sender, so likes stay and no unknown link gets in
    const byUrl = new Map(this.audioSources.map((source) => [source.url, source]));
    const reordered = newOrder.flatMap(({ url }) => byUrl.get(url) ?? []);
    if (new Set(reordered).size !== this.audioSources.length) return new Error("Songs don't match the queue");
    this.audioSources = reordered;
  }
}
