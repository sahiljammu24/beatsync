import { mockR2 } from "@/__tests__/mocks/r2";
import { createMockServer, createMockWs } from "@/__tests__/mocks/websocket";
import { BackupManager } from "@/managers/BackupManager";
import { globalManager } from "@/managers/GlobalManager";
import { handleMessage, handleOpen } from "@/routes/websocketHandlers";
import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from "bun:test";

const ROOM_ID = "youtube-room";
const VIDEO_ID = "dQw4w9WgXcQ";
const SONG_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}#Artist%20-%20Song`;

mockR2({
  getLatestFileWithPrefix: mock(() => "state-backup/latest.json"),
  downloadJSON: mock(() => ({
    timestamp: Date.now(),
    data: {
      rooms: {
        [ROOM_ID]: { ...globalManager.getOrCreateRoom("empty").createBackup(), audioSources: [{ url: SONG_URL }] },
      },
    },
  })),
  validateAudioFileExists: mock(() => false), // storage has no such file
});

describe("YouTube songs", () => {
  beforeEach(() => {
    for (const id of globalManager.getRoomIds()) globalManager.deleteRoom(id);
  });
  afterEach(() => mock.restore());

  const setup = (status: number, body: object = { title: "Song", author_name: "Artist - Topic" }) => {
    const fetchMock = mock(() => Promise.resolve(Response.json(body, { status })));
    spyOn(globalThis, "fetch").mockImplementation(fetchMock as unknown as typeof fetch);
    const server = createMockServer();
    const [admin, guest] = ["admin", "guest"].map((clientId) => {
      const ws = createMockWs({ clientId, roomId: ROOM_ID });
      handleOpen(ws, server);
      return ws;
    });
    const room = globalManager.getRoom(ROOM_ID)!;
    room.setAdmin({ targetClientId: "admin", isAdmin: true });
    room.setAdmin({ targetClientId: "guest", isAdmin: false });
    room.setPlaybackControls("ADMIN_ONLY");
    const add = async (ws: typeof admin, videoId = VIDEO_ID) => {
      await handleMessage(ws, JSON.stringify({ type: "ADD_YOUTUBE_SONG", videoId }), server);
      await Bun.sleep(5);
      return room.getAudioSources().map((source) => source.url);
    };
    return { room, admin, guest, add, fetchMock };
  };

  it("turns a guest's song into a chat request, until an admin adds it", async () => {
    const { room, admin, guest, add } = setup(200);
    expect(await add(guest)).toEqual([]);
    const requests = () =>
      room.getFullChatHistory().map(({ clientId, text, videoId }) => ({ clientId, text, videoId }));
    expect(requests()).toEqual([{ clientId: "guest", text: "Artist - Song", videoId: VIDEO_ID }]);

    expect(await add(admin)).toEqual([SONG_URL]);
    await add(guest); // already in the queue
    expect(requests()).toHaveLength(1);
  });

  it("finds a suggested song by name, and only asks for it when a guest picks it", async () => {
    const found = { id: { videoId: VIDEO_ID }, snippet: { title: "Song", channelTitle: "Artist", thumbnails: {} } };
    const { room, admin, guest } = setup(200, { items: [found], title: "Song", author_name: "Artist - Topic" });
    const pick = JSON.stringify({ type: "ADD_SONG_BY_NAME", name: "Artist Suggested", accessToken: "token" });

    await handleMessage(guest, pick, createMockServer());
    await Bun.sleep(5);
    expect(room.getAudioSources()).toEqual([]);
    expect(room.getFullChatHistory().map(({ videoId }) => videoId)).toEqual([VIDEO_ID]);

    await handleMessage(admin, pick, createMockServer());
    await Bun.sleep(5);
    expect(room.getAudioSources().map((source) => source.url)).toEqual([SONG_URL]);
  });

  it("adds playlists only for people who control the music, and keeps sign-ins out of the logs", async () => {
    const { admin, guest, fetchMock } = setup(200, { items: [] });
    const logs = [spyOn(console, "log"), spyOn(console, "error")];
    const message = JSON.stringify({ type: "ADD_YOUTUBE_PLAYLIST", playlistId: "LL", accessToken: "secret-token" });

    await handleMessage(guest, message, createMockServer());
    expect(fetchMock).not.toHaveBeenCalled();
    await handleMessage(admin, message, createMockServer());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const byName = JSON.stringify({ type: "ADD_SONG_BY_NAME", name: "Artist Song", accessToken: "secret-token" });
    await handleMessage(guest, byName, createMockServer());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(logs.map((log) => log.mock.calls))).not.toContain("secret-token");
  });

  it("adds nothing for an admin who loses their rights during the lookup", async () => {
    const { room, admin, add } = setup(200);
    const video = { id: VIDEO_ID, snippet: { title: "Song", channelTitle: "Artist" }, status: { embeddable: true } };
    spyOn(globalThis, "fetch").mockImplementation(((address: string) => {
      room.setAdmin({ targetClientId: "admin", isAdmin: false });
      const items = address.includes("/videos") ? [video] : [{ contentDetails: { videoId: VIDEO_ID } }];
      return Promise.resolve(Response.json({ title: "Song", author_name: "Artist", items }));
    }) as unknown as typeof fetch);

    const playlist = JSON.stringify({ type: "ADD_YOUTUBE_PLAYLIST", playlistId: "PL1", accessToken: "token" });
    await handleMessage(admin, playlist, createMockServer());
    expect(room.getAudioSources()).toEqual([]);

    room.setAdmin({ targetClientId: "admin", isAdmin: true });
    expect(await add(admin)).toEqual([]);
    expect(room.getFullChatHistory()).toHaveLength(1); // asked for in the chat instead
  });

  it("lets a guest ask to play a queued song, once a minute", async () => {
    const { room, admin, guest, add } = setup(200);
    const ask = (songUrl: string) =>
      handleMessage(guest, JSON.stringify({ type: "SEND_CHAT_MESSAGE", text: "Song", songUrl }), createMockServer());
    const asked = () => room.getFullChatHistory().map((message) => message.songUrl);

    await ask(SONG_URL); // not in the queue yet
    expect(asked()).toEqual([]);
    await add(admin);
    await ask(SONG_URL);
    await ask(SONG_URL);
    expect(asked()).toEqual([SONG_URL]);
  });

  it("adds a named song once", async () => {
    const { admin, add, fetchMock } = setup(200);
    expect(await add(admin, "../../other")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();

    expect(await add(admin)).toEqual([SONG_URL]);
    expect(await add(admin)).toEqual([SONG_URL]);
  });

  it("leaves out songs that can't play outside YouTube", async () => {
    const { admin, add } = setup(401);
    expect(await add(admin)).toEqual([]);
  });

  it("keeps songs when the server restarts, though storage has no file for them", async () => {
    await BackupManager.restoreState();
    expect(globalManager.getRoom(ROOM_ID)?.getAudioSources()).toEqual([{ url: SONG_URL }]);
  });
});
