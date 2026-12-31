# PlayTogether

One song on every device, in time. Open the same room on your phones, laptops and tablets, and PlayTogether plays the music on all of them at the same moment, like one set of speakers.

Try it: [beatsync-nine-azure.vercel.app](https://beatsync-nine-azure.vercel.app). The first visit after a quiet spell can take about a minute, while the server wakes up.

## What it does

**Rooms**

- Start a room and invite people with a link, a QR code or its 6-digit number. No account needed.
- Choose whether everyone or only admins control the music. Others can ask for songs in the chat.
- Share the sound of a browser tab live with the whole room.
- Talk together on a voice call, up to 10 people at once, while the music keeps playing. Test how you sound first. Admins can mute someone, and each person can switch it off.
- Send emoji that float up on everyone's screen.

**Music**

- Paste a YouTube or YouTube Music link, or upload your own files.
- Search YouTube by name and add playlists (the first 200 songs) after signing in with Google.
- Get suggestions that match the last song played, added or moved.
- Like songs in the queue. Anyone can, and the most liked play next.
- Follow the lyrics in full screen, from [LRCLIB](https://lrclib.net). The song's name is sent there to find them.
- Save a queue of YouTube songs in your browser and add it again in any room.
- Paste a song list or CSV file, and PlayTogether looks for the songs on [Audius](https://audius.co).

**Sound**

- Devices compare clocks with the server all the time, so they play within milliseconds of each other.
- Move the sound around the room by giving each device its own volume.
- Set a sleep timer that stops the music for everyone.
- The screen stays on while the room is open, in browsers that allow it.

Use each device's own speakers. Bluetooth adds a delay.

## Run it on your computer

You need [Bun](https://bun.sh). Create `apps/client/.env`:

```sh
NEXT_PUBLIC_API_URL=http://localhost:8080
NEXT_PUBLIC_WS_URL=ws://localhost:8080/ws
```

Then:

```sh
bun install    # once
bun dev        # website on http://localhost:3000, server on port 8080
bun run test   # all tests
```

YouTube links and search work right away. Google sign-in and uploads need the setup below.

### YouTube search

Searching by name works without a key: the server reads YouTube's public results page. YouTube doesn't support this, so it can stop working, and it may go against [YouTube's terms](https://www.youtube.com/t/terms).

An optional key takes over when that fails, and adds popular songs to the suggestions:

1. In the [Google Cloud console](https://console.cloud.google.com/apis/library), enable "YouTube Data API v3".
2. Under Credentials, create an API key and restrict it to "YouTube Data API v3".
3. Set `YOUTUBE_API_KEY` to it for the server. Keep it secret. It covers about 100 searches a day.

### Google sign-in

Only needed to add YouTube playlists.

1. In the [Google Cloud console](https://console.cloud.google.com/apis/library), enable "YouTube Data API v3".
2. Create an OAuth client ID of type "Web application".
3. Under "Authorized JavaScript origins", add your website's address, and `http://localhost:3000` for development. Addresses must be `https` or localhost.
4. Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` to the client ID and build the website again. The client ID isn't a secret. The client secret isn't used.

Limits to know about:

- Until Google verifies the app, people see a warning first, and only 100 can sign in.

### Uploads

Uploads need S3-compatible storage. To use a local folder during development, put this in `apps/server/.env` and run `bun run dev:storage` from `apps/server` before starting the server:

```sh
S3_BUCKET_NAME=beatsync-local
S3_PUBLIC_URL=http://127.0.0.1:9000
S3_ENDPOINT=http://127.0.0.1:9000
S3_ACCESS_KEY_ID=local
S3_SECRET_ACCESS_KEY=local
```

## Put it online

The website runs on [Vercel](https://vercel.com). The server keeps rooms in memory and holds connections open, so it needs a host that runs one copy all the time, such as [Render](https://render.com). Set up the server first, because the website needs its address.

1. **Server:** create a web service from this repository's `Dockerfile`, with exactly one instance. For uploads and room backups, also add the five `S3_` values from above with your real storage, and allow `GET` and `PUT` from your website's address in the storage's CORS settings.
2. **Website:** import the repository in Vercel, set the root directory to `apps/client`, and add these before the first build, plus `NEXT_PUBLIC_GOOGLE_CLIENT_ID` if you use Google sign-in:

```sh
NEXT_PUBLIC_API_URL=https://your-server-address
NEXT_PUBLIC_WS_URL=wss://your-server-address/ws
```

Without storage, rooms are lost whenever the server restarts. Online, the server doesn't tell visitors which rooms exist or who is in them.

## How the code is laid out

| Folder            | What's in it                                        |
| ----------------- | --------------------------------------------------- |
| `apps/client`     | Website: Next.js, Tailwind and Shadcn/ui            |
| `apps/server`     | Server: Bun, HTTP and WebSocket                     |
| `packages/shared` | Message formats used by both the website and server |

- New songs go right after the current one, or on top of the queue when nothing has played.
- Suggestions look up the song's artist on Deezer, which needs no account. If the artist isn't known there, popular YouTube songs are shown instead.
- Playlist import searches Audius, or `PROVIDER_URL` if it is set.

## Credits

PlayTogether is built on [Beatsync](https://github.com/freeman-jiang/beatsync) by Freeman Jiang, and some code names still say `beatsync`. Both are under the [MIT License](LICENSE).
