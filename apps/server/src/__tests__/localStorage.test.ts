import { afterAll, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { createStorageHandler } from "../../scripts/local-storage";

describe("local storage", () => {
  const dir = mkdtempSync(join(tmpdir(), "beatsync-storage-"));
  const handle = createStorageHandler(dir);
  const api = "http://127.0.0.1:9000/beatsync-local";
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("round-trips keys with characters Windows forbids in file names", async () => {
    // Real upload names carry ":" from the timestamp and "*" from sanitizing
    const name = encodeURIComponent("ਗੀਤ * 100% & more☆2026-12-26T19-37:53.320Z.mp3");

    await handle(new Request(`${api}/room-123456/${name}`, { method: "PUT", body: "audio" }));

    // Public URLs have no bucket segment
    const publicUrl = `http://127.0.0.1:9000/room-123456/${name}`;
    expect(await (await handle(new Request(publicUrl))).text()).toBe("audio");

    const listed = await (await handle(new Request(`${api}/?list-type=2&prefix=room-123456`))).text();
    expect(listed).toContain("<Key>room-123456/ਗੀਤ * 100% &amp; more☆2026-12-26T19-37:53.320Z.mp3</Key><Size>5</Size>");
    const other = await (await handle(new Request(`${api}/?list-type=2&prefix=room-999999`))).text();
    expect(other).not.toContain("<Key>");

    await handle(new Request(`${api}/room-123456/${name}`, { method: "DELETE" }));
    expect((await handle(new Request(publicUrl))).status).toBe(404);
  });

  it("limits other devices on the network to room audio", async () => {
    const status = async (path: string, method = "GET") =>
      (await handle(new Request(`${api}/${path}`, { method, body: method === "PUT" ? "x" : undefined }), false)).status;

    expect(await status("room-123456/song.mp3", "PUT")).toBe(200);
    expect(await status("room-123456/song.mp3")).toBe(200);
    expect(await status("room-123456/song.mp3", "DELETE")).toBe(403);
    expect(await status("?list-type=2")).toBe(403);
    expect(await status("state-backup/backup.json")).toBe(403);
    expect(await status("room-123456/%2e%2e/state-backup/backup.json", "PUT")).toBe(403);
  });
});
