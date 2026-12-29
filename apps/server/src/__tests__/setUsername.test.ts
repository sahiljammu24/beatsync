import { mockR2 } from "@/__tests__/mocks/r2";
import { createMockServer, createMockWs } from "@/__tests__/mocks/websocket";
import { globalManager } from "@/managers/GlobalManager";
import { handleMessage, handleOpen } from "@/routes/websocketHandlers";
import { expect, it } from "bun:test";

mockR2();

it("renames only the sender, and refuses blank or too long names", async () => {
  const server = createMockServer();
  const [a, b] = ["a", "b"].map((clientId) => createMockWs({ clientId, username: clientId, roomId: "rename-room" }));
  handleOpen(a, server);
  handleOpen(b, server);
  const names = () =>
    globalManager
      .getRoom("rename-room")!
      .getClients()
      .map((client) => client.username);
  const rename = (username: string) =>
    handleMessage(b, JSON.stringify({ type: "SET_USERNAME", username, clientId: "a" }), server);

  await rename("  Asha & Co  ");
  expect(names()).toEqual(["a", "Asha & Co"]);

  await rename("   ");
  await rename("x".repeat(31));
  expect(names()).toEqual(["a", "Asha & Co"]);

  globalManager.deleteRoom("rename-room");
});
