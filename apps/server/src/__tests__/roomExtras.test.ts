import { afterEach, beforeEach, describe, expect, it, vi } from "bun:test";
import { mockR2 } from "@/__tests__/mocks/r2";
import { createMockServer, createMockWs } from "@/__tests__/mocks/websocket";
import { globalManager } from "@/managers/GlobalManager";
import { handleMessage, handleOpen } from "@/routes/websocketHandlers";

mockR2();

const ROOM_ID = "extras-room";
const song = (name: string) => `https://example.com/${name}.mp3`;

const setup = () => {
  for (const id of globalManager.getRoomIds()) globalManager.deleteRoom(id);
  const server = createMockServer();
  const [admin, guest] = ["admin", "guest"].map((clientId) => {
    const ws = createMockWs({ clientId, roomId: ROOM_ID });
    handleOpen(ws, server);
    return ws;
  });
  const room = globalManager.getRoom(ROOM_ID)!;
  room.addAudioSource(...["a", "b", "c", "d"].map((name) => ({ url: song(name) })));
  const send = (ws: typeof admin, message: object) => handleMessage(ws, JSON.stringify(message), server);
  const like = (ws: typeof admin, name: string) => send(ws, { type: "LIKE_SONG", url: song(name) });
  const play = (name: string) =>
    room.executeImmediatePlay({ type: "PLAY", audioSource: song(name), trackTimeSeconds: 0 }, server);
  const order = () =>
    room
      .getAudioSources()
      .map((source) => source.url.slice(-5, -4))
      .join("");
  return { room, server, admin, guest, send, like, play, order };
};

describe("liked songs", () => {
  it("play next, most liked first, and lose their likes once they start", async () => {
    const { room, admin, guest, like, play, order } = setup();
    play("a");
    await like(guest, "c");
    expect(order()).toBe("acbd");
    await like(guest, "d");
    await like(admin, "d");
    expect(order()).toBe("adcb");
    await like(admin, "a"); // already playing
    expect(room.getAudioSources()[0].likes).toBeUndefined();

    play("b"); // chosen by hand, and the liked songs follow it
    expect(order()).toBe("abdc");
    play("d");
    expect(room.getAudioSources().map((source) => source.likes?.length ?? 0)).toEqual([0, 0, 0, 1]);

    await like(guest, "c"); // taken back
    expect(room.getAudioSources().some((source) => source.likes?.length)).toBe(false);
  });

  it("keep their likes when an admin moves them, and no new link gets in", async () => {
    const { room, admin, guest, send, like, order } = setup();
    await like(guest, "b");
    const move = (names: string[]) =>
      send(admin, { type: "REORDER_AUDIO_SOURCES", reorderedAudioSources: names.map((name) => ({ url: song(name) })) });
    await move(["d", "c", "b", "a"]);
    expect(order()).toBe("dcba");
    expect(room.getAudioSources()[2].likes).toEqual(["guest"]);
    await move(["d", "c", "b", "x"]);
    await move(["d", "c", "b", "b"]);
    expect(order()).toBe("dcba");
  });
});

describe("sleep timer", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("pauses the song for everyone, unless it is turned off", async () => {
    const { room, admin, guest, send, play } = setup();
    play("a");
    await send(guest, { type: "SET_SLEEP_TIMER", minutes: 1 }); // not an admin
    expect(room.getSleepTimerEnd()).toBeNull();

    await send(admin, { type: "SET_SLEEP_TIMER", minutes: 15 });
    await send(admin, { type: "SET_SLEEP_TIMER", minutes: null });
    vi.advanceTimersByTime(16 * 60_000);
    expect(room.getPlaybackState().type).toBe("playing");

    await send(admin, { type: "SET_SLEEP_TIMER", minutes: 15 });
    vi.advanceTimersByTime(16 * 60_000);
    expect(room.getPlaybackState()).toMatchObject({ type: "paused", audioSource: song("a") });
    expect(room.getSleepTimerEnd()).toBeNull();
  });
});

describe("saved songs", () => {
  it("are added in order by admins only, without songs already queued", async () => {
    const { room, admin, guest, send } = setup();
    const songs = ["aaaaaaaaaaa", "bbbbbbbbbbb", "aaaaaaaaaaa"].map((videoId) => ({ videoId, title: "A - B" }));
    await send(guest, { type: "ADD_SAVED_SONGS", songs });
    expect(room.getAudioSources()).toHaveLength(4);
    await send(admin, { type: "ADD_SAVED_SONGS", songs });
    await send(admin, { type: "ADD_SAVED_SONGS", songs });
    const urls = room.getAudioSources().map((source) => source.url);
    expect(urls).toHaveLength(6);
    expect(urls[0]).toContain("aaaaaaaaaaa");
    expect(urls[1]).toContain("bbbbbbbbbbb");
  });
});
