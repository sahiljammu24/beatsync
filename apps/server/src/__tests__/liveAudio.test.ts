// Live sound must only be relayed from the admin who holds the live slot.
import { mockR2 } from "@/__tests__/mocks/r2";
import { createMockServer, createMockWs } from "@/__tests__/mocks/websocket";
import { globalManager } from "@/managers/GlobalManager";
import { handleClose, handleMessage, handleOpen } from "@/routes/websocketHandlers";
import { MAX_CALLERS } from "@beatsync/shared";
import { beforeEach, describe, expect, it, spyOn } from "bun:test";

mockR2();

const ROOM_ID = "live-test-room";
const FRAME = Buffer.alloc(100, 1);
const VOICE = Buffer.alloc(100); // voice frames start with 0

describe("live audio relay", () => {
  beforeEach(() => {
    for (const id of globalManager.getRoomIds()) globalManager.deleteRoom(id);
  });

  const setup = () => {
    const server = createMockServer();
    const publish = spyOn(server, "publish");
    const [a, b] = ["a", "b"].map((clientId) => {
      const ws = createMockWs({ clientId, roomId: ROOM_ID });
      handleOpen(ws, server);
      return ws;
    });
    const room = globalManager.getRoom(ROOM_ID)!;
    const relayed = async (ws: typeof a, frame = FRAME) => {
      publish.mockClear();
      await handleMessage(ws, frame, server);
      return publish.mock.calls.length === 1;
    };
    const setLive = (ws: typeof a, active: boolean) =>
      handleMessage(ws, JSON.stringify({ type: "SET_LIVE_AUDIO", active }), server);
    return { server, room, a, b, relayed, setLive };
  };

  it("relays only the admin who started first, until any admin stops it", async () => {
    const { room, a, b, relayed, setLive } = setup();
    room.setAdmin({ targetClientId: "a", isAdmin: true });
    room.setAdmin({ targetClientId: "b", isAdmin: true });

    expect(await relayed(a)).toBe(false);
    await setLive(a, true);
    await setLive(b, true);
    expect(await relayed(a)).toBe(true);
    expect(await relayed(b)).toBe(false);
    expect(await relayed(a, Buffer.alloc(65 * 1024, 1))).toBe(false);

    await setLive(b, false);
    expect(await relayed(a)).toBe(false);
  });

  it("refuses listeners and people who lost admin, and frees the slot on leave", async () => {
    const { server, room, a, b, relayed, setLive } = setup();
    room.setAdmin({ targetClientId: "a", isAdmin: true });
    room.setAdmin({ targetClientId: "b", isAdmin: false });

    await setLive(b, true);
    expect(await relayed(b)).toBe(false);

    await setLive(a, true);
    await setLive(b, false); // a listener can't stop it either
    expect(await relayed(a)).toBe(true);
    room.setAdmin({ targetClientId: "b", isAdmin: true });
    room.setAdmin({ targetClientId: "a", isAdmin: false });
    expect(await relayed(a)).toBe(false);

    handleClose(a, server);
    await setLive(b, true);
    expect(await relayed(b)).toBe(true);
  });

  it("lets only admins mute someone, who stays muted after coming back", async () => {
    const { server, room, a, b } = setup();
    const mute = (ws: typeof a, clientId: string, isMuted: boolean) =>
      handleMessage(ws, JSON.stringify({ type: "SET_MUTED", clientId, isMuted }), server);
    const canTalk = async (ws: typeof a) => {
      await handleMessage(ws, JSON.stringify({ type: "SET_IN_CALL", active: true }), server);
      return room.getVoiceId(ws.data.clientId) !== undefined;
    };
    expect(await canTalk(a)).toBe(true);
    expect(await canTalk(b)).toBe(true);
    await mute(b, "a", true);
    expect(room.getVoiceId("a")).toBeDefined();

    await mute(a, "b", true);
    expect(room.getVoiceId("b")).toBeUndefined();
    handleClose(b, server);
    handleOpen(b, server);
    await mute(b, "b", false);
    expect(await canTalk(b)).toBe(false);

    const setAdmin = (isAdmin: boolean) =>
      handleMessage(a, JSON.stringify({ type: "SET_ADMIN", clientId: "b", isAdmin }), server);
    await setAdmin(true);
    expect(await canTalk(b)).toBe(true);
    await setAdmin(false); // still muted, so losing admin ends the talking too
    expect(room.getVoiceId("b")).toBeUndefined();

    await mute(a, "b", false);
    expect(await canTalk(b)).toBe(true);
  });

  it("lets everyone talk at once and marks each voice, until they leave", async () => {
    const { server, room, a, b } = setup();
    const call = (ws: typeof a, active: boolean) =>
      handleMessage(ws, JSON.stringify({ type: "SET_IN_CALL", active }), server);
    /** The number others hear this voice under. */
    const heard = async (ws: typeof a, frame = Buffer.from(VOICE)) => {
      const publish = spyOn(ws, "publish");
      publish.mockClear();
      await handleMessage(ws, frame, server);
      return publish.mock.calls.length === 1 ? -frame.readDoubleLE(0) : null;
    };

    expect(await heard(b)).toBeNull();
    await call(a, true);
    await call(b, true);
    expect(await heard(a)).toBe(1);
    expect(await heard(b)).toBe(2);
    const pretending = Buffer.from(VOICE);
    pretending.writeDoubleLE(-1, 0);
    expect(await heard(b, pretending)).toBe(2); // not as someone else
    expect(await heard(b, Buffer.alloc(5 * 1024))).toBeNull();

    await call(b, false);
    expect(await heard(b)).toBeNull();
    expect(await heard(a)).toBe(1);

    await call(b, true);
    handleClose(b, server);
    expect(room.getVoiceId("b")).toBeUndefined();
    handleOpen(b, server); // a new page starts with its microphone off
    expect(await heard(b)).toBeNull();

    for (let i = 0; i < MAX_CALLERS; i++) handleOpen(createMockWs({ clientId: `c${i}`, roomId: ROOM_ID }), server);
    for (let i = 0; i < MAX_CALLERS; i++) room.setInCall(`c${i}`, true);
    expect(room.getVoiceId(`c${MAX_CALLERS - 2}`)).toBeDefined();
    expect(room.getVoiceId(`c${MAX_CALLERS - 1}`)).toBeUndefined(); // full, together with a
  });
});
