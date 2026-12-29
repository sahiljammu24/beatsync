import { expect, it } from "bun:test";
import { getScannedRoomId } from "../room";

it("reads the room from invite links on any address, and nothing else", () => {
  expect(getScannedRoomId("https://old-link.trycloudflare.com/room/123456")).toBe("123456");
  expect(getScannedRoomId("http://192-168-1-2.sslip.io:3001/room/123456?x=1")).toBe("123456");
  expect(getScannedRoomId("123456")).toBe("123456");
  expect(getScannedRoomId("https://example.com/room/1234567")).toBeNull();
  expect(getScannedRoomId("https://example.com/pay/123456")).toBeNull();
  expect(getScannedRoomId("WIFI:S:123456;;")).toBeNull();
});
