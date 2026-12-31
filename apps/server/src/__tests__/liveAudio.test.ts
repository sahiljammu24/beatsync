// Live sound must only be relayed from the admin who holds the live slot.
import { mockR2 } from "@/__tests__/mocks/r2";
import { createMockServer, createMockWs } from "@/__tests__/mocks/websocket";
import { globalManager } from "@/managers/GlobalManager";
import { handleClose, handleMessage, handleOpen } from "@/routes/websocketHandlers";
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

  it("lets one person talk at a time, without admin, until they let go, leave or run out of time", async () => {
    const { server, a, b } = setup();
    const talk = (ws: typeof a, active: boolean) =>
      handleMessage(ws, JSON.stringify({ type: "SET_TALKING", active }), server);
    const heard = async (ws: typeof a, frame = VOICE) => {
      const publish = spyOn(ws, "publish");
      publish.mockClear();
      await handleMessage(ws, frame, server);
      return publish.mock.calls.length === 1;
    };

    expect(await heard(b)).toBe(false);
    await talk(b, true);
    await talk(a, true);
    await talk(a, false); // someone else can't end it
    expect(await heard(b)).toBe(true);
    expect(await heard(a)).toBe(false);
    expect(await heard(b, Buffer.alloc(17 * 1024))).toBe(false);

    await talk(b, false);
    expect(await heard(b)).toBe(false);

    await talk(b, true);
    const clock = spyOn(performance, "now").mockReturnValue(performance.now() + 61_000);
    expect(await heard(b)).toBe(false);
    clock.mockRestore();

    handleClose(b, server);
    await talk(a, true);
    expect(await heard(a)).toBe(true);
  });
});
