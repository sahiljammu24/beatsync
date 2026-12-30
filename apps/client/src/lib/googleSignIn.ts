const SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
const API = "https://www.googleapis.com/youtube/v3/playlists";

/** Not a secret. Google sign-in stays hidden until this is set. */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

interface TokenResponse {
  access_token: string;
  expires_in: number | string;
  error?: string;
}

interface GoogleOAuth {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback: (error: { type: string }) => void;
  }) => { requestAccessToken: () => void };
  hasGrantedAllScopes: (response: TokenResponse, scope: string) => boolean;
  revoke: (accessToken: string, done: () => void) => void;
}

const getGoogle = () => (window as { google?: { accounts?: { oauth2?: GoogleOAuth } } }).google?.accounts?.oauth2;

/** Load it before the button is pressed: browsers block a sign-in window that opens too long after the press. */
export const loadGoogle = () =>
  new Promise<true>((resolve, reject) => {
    if (getGoogle()) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => resolve(true);
    script.onerror = () => {
      script.remove();
      reject(new Error("Couldn't reach Google. Check your connection or ad blocker, then try again."));
    };
    document.head.append(script);
  });

export interface SignIn {
  accessToken: string;
  expiresAt: number;
}

/** Resolves to null if the person closed Google's window. */
export const signIn = () =>
  new Promise<SignIn | null>((resolve, reject) => {
    const google = getGoogle();
    if (!google || !GOOGLE_CLIENT_ID) return reject(new Error("Google sign-in isn't ready. Try again."));
    google
      .initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: SCOPE,
        callback: (response) => {
          if (response.error === "access_denied") return resolve(null);
          if (response.error) return reject(new Error("Google couldn't sign you in. Try again."));
          if (!google.hasGrantedAllScopes(response, SCOPE)) {
            return reject(
              new Error("PlayTogether needs permission to view your YouTube account. Sign in again and tick it.")
            );
          }
          resolve({
            accessToken: response.access_token,
            expiresAt: Date.now() + Number(response.expires_in) * 1000,
          });
        },
        error_callback: ({ type }) => {
          if (type === "popup_closed") return resolve(null);
          reject(new Error("Google's window didn't open. Allow pop-ups for this site, then try again."));
        },
      })
      .requestAccessToken();
  });

/** Also takes back the permission given to PlayTogether. */
export const signOut = ({ accessToken }: SignIn) => getGoogle()?.revoke(accessToken, () => {});

export interface MyPlaylist {
  id: string;
  title: string;
  songs?: number;
  cover?: string;
}

interface PlaylistSnippet {
  title: string;
  thumbnails?: { medium?: { url: string } };
}

interface PlaylistsPage {
  items?: { id: string; snippet: PlaylistSnippet; contentDetails: { itemCount: number } }[];
  nextPageToken?: string;
}

/** Asked straight from this browser, so the list never passes through the PlayTogether server. */
export const getMyPlaylists = async ({ accessToken }: SignIn): Promise<MyPlaylist[]> => {
  const playlists: MyPlaylist[] = [{ id: "LL", title: "Liked videos" }]; // YouTube's fixed ID, missing from its list
  let pageToken = "";
  do {
    const params = new URLSearchParams({ part: "snippet,contentDetails", mine: "true", maxResults: "50", pageToken });
    const response = await fetch(`${API}?${params}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (response.status === 404) break; // a Google account that never used YouTube
    if (!response.ok) throw new Error("Couldn't load your playlists. Try again.");
    const page = (await response.json()) as PlaylistsPage;
    for (const { id, snippet, contentDetails } of page.items ?? []) {
      playlists.push({
        id,
        title: snippet.title,
        songs: contentDetails.itemCount,
        cover: contentDetails.itemCount > 0 ? snippet.thumbnails?.medium?.url : undefined, // else a grey placeholder
      });
    }
    pageToken = page.nextPageToken ?? "";
  } while (pageToken);
  return playlists;
};
