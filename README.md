# Beatsync

Beatsync is a high-precision web audio player built for multi-device playback. The official app is [beatsync.gg](https://www.beatsync.gg/).

https://github.com/user-attachments/assets/2aa385a7-2a07-4ab5-80b1-fda553efc57b

## Features

- **Millisecond-accurate synchronization**: Abstracts [NTP-inspired](https://en.wikipedia.org/wiki/Network_Time_Protocol) time synchronization primitives to achieve a high degree of accuracy
- **Cross-platform**: Works on any device with a modern browser (Chrome recommended for best performance)
- **Spatial audio:** Allows controlling device volumes through a virtual listening source for interesting sonic effects
- **Polished interface**: Smooth loading states, status indicators, and all UI elements come built-in
- **Self-hostable**: Run your own instance with a few commands


> [!NOTE]
> Beatsync is in early development. Mobile support is working, but experimental. Please consider creating an issue or contributing with a PR if you run into problems!

## Quickstart

This project uses [Turborepo](https://turbo.build/repo).

Fill in the `.env` file in `apps/client` with the following:

```sh
NEXT_PUBLIC_API_URL=http://localhost:8080
NEXT_PUBLIC_WS_URL=ws://localhost:8080/ws
```

Run the following commands to start the server and client:

```sh
bun install          # installs once for all workspaces
bun dev              # starts both client (:3000) and server (:8080)
```

"Import playlist" takes a pasted song list or an exported CSV and looks for the same songs on [Audius](https://audius.co), or on `PROVIDER_URL` if set.

The search box searches YouTube. Pasting a YouTube or YouTube Music song link works without setup. To search by name or paste a playlist link (first 200 songs, public or unlisted), enable "YouTube Data API v3" in the [Google Cloud console](https://console.cloud.google.com/apis/library), create an API key, and put it in `apps/server/.env` as `YOUTUBE_API_KEY=`. A free key allows about 100 searches a day. People who can't add songs can still search: their pick appears in the chat as a request that an admin can add. Choosing a song already in the queue asks an admin to play it.

Admins can also sign in with Google to add their own playlists, private ones included. This is off until you set it up in the same Google Cloud project: create an OAuth client ID of type "Web application", add the website's address (and `http://localhost:3000` for development) under "Authorized JavaScript origins", and build the website with `NEXT_PUBLIC_GOOGLE_CLIENT_ID=` set to it. Origins must be `https` or localhost. The client ID isn't a secret; the client secret isn't used. Until Google verifies the app, only the test users you list can sign in without limits or warnings.

Uploads need S3-compatible storage. To keep them in a local folder during development, put this in `apps/server/.env` and run `bun run dev:storage` from `apps/server` before starting the server:

```sh
S3_BUCKET_NAME=beatsync-local
S3_PUBLIC_URL=http://127.0.0.1:9000
S3_ENDPOINT=http://127.0.0.1:9000
S3_ACCESS_KEY_ID=local
S3_SECRET_ACCESS_KEY=local
```

### Going online

The website runs on [Vercel](https://vercel.com). The server keeps rooms in memory and holds connections open, so it needs a host that runs one copy all the time, such as [Render](https://render.com). Set up the server first, because the website needs its address.

1. **Server:** create a web service from this repository's `Dockerfile`, with exactly one instance. Add `YOUTUBE_API_KEY`. For uploads and room backups, also add the five `S3_` values from above with your real storage, and allow `GET` and `PUT` from your website's address in the storage's CORS settings.
2. **Website:** import the repository in Vercel, set the root directory to `apps/client`, and add these before the first build:

```sh
NEXT_PUBLIC_API_URL=https://your-server-address
NEXT_PUBLIC_WS_URL=wss://your-server-address/ws
```

Online, the server doesn't tell visitors which rooms exist or who is in them.

| Directory         | Purpose                                                        |
| ----------------- | -------------------------------------------------------------- |
| `apps/server`     | Bun HTTP + WebSocket server                                    |
| `apps/client`     | Next.js frontend with Tailwind & Shadcn/ui                     |
| `packages/shared` | Type-safe schemas and functions shared between client & server |
