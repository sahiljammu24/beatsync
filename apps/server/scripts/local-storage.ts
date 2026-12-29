/**
 * Dev-only stand-in for R2: speaks just enough S3 for src/lib/r2.ts and keeps files in a local folder.
 * Never deploy this: it does not check credentials.
 */
import { mkdirSync, readdirSync } from "fs";
import { unlink } from "fs/promises";
import { join } from "path";
import { corsHeaders } from "../src/utils/responses";

const BUCKET = "beatsync-local";

// Object keys contain characters Windows forbids in file names. Escaping "/" too keeps the folder flat,
// so a key can never point outside it.
const toFileName = (key: string) =>
  key.replace(/[%/\\:*?"<>|]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`);

const xml = (body: string, status = 200) =>
  new Response(`<?xml version="1.0" encoding="UTF-8"?>${body}`, {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/xml" },
  });

export function createStorageHandler(dir: string) {
  mkdirSync(dir, { recursive: true });

  return async (req: Request, isLocal = true): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

    const url = new URL(req.url);
    // S3 API paths start with the bucket, public URLs do not
    const key = decodeURIComponent(url.pathname).replace(new RegExp(`^/(${BUCKET}(/|$))?`), "");

    // Other devices on the network may only fetch and add room audio: no listing, deleting or backups
    const isRoomAudio = /^room-\d{6}\/.+/.test(key) && ["GET", "HEAD", "PUT"].includes(req.method);
    if (!isLocal && !isRoomAudio) return xml("<Error><Code>AccessDenied</Code></Error>", 403);

    if (!key) {
      if (req.method === "GET" && url.searchParams.has("list-type")) {
        const prefix = url.searchParams.get("prefix") ?? "";
        const contents = readdirSync(dir)
          .map((name) => ({ key: decodeURIComponent(name), size: Bun.file(join(dir, name)).size }))
          .filter((obj) => obj.key.startsWith(prefix))
          .map((obj) => `<Contents><Key>${Bun.escapeHTML(obj.key)}</Key><Size>${obj.size}</Size></Contents>`);
        return xml(`<ListBucketResult>${contents.join("")}</ListBucketResult>`);
      }
      // Batch delete lands here; r2.ts falls back to single deletes on this code
      return xml("<Error><Code>NotImplemented</Code><Message>NotImplemented</Message></Error>", 501);
    }

    const file = Bun.file(join(dir, toFileName(key)));

    if (req.method === "PUT") {
      await Bun.write(file, await req.arrayBuffer());
      return new Response(null, { headers: corsHeaders });
    }

    if (!(await file.exists())) {
      return xml("<Error><Code>NoSuchKey</Code><Message>Not found</Message></Error>", 404);
    }

    if (req.method === "DELETE") {
      await unlink(file.name!);
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    return new Response(file, { headers: corsHeaders });
  };
}

if (import.meta.main) {
  const dir = join(import.meta.dir, "../local-storage");
  const handle = createStorageHandler(dir);
  const server = Bun.serve({
    hostname: "0.0.0.0", // So phones on the same network can play the audio
    port: 9000,
    fetch: (req, server) => {
      const address = server.requestIP(req)?.address;
      return handle(req, address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1");
    },
  });
  console.log(`Local storage on ${server.url} -> ${dir}`);
}
