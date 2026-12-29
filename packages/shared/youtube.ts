const HOSTS = /^(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)$/;

const parseLink = (link: string): URL | null => {
  const text = link.trim();
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    return HOSTS.test(url.hostname) ? url : null;
  } catch {
    return null;
  }
};

/** The song in a YouTube or YouTube Music link: "" if the link has no single song (a playlist), null if it isn't YouTube. */
export const getYouTubeId = (link: string): string | null => {
  const url = parseLink(link);
  if (!url) return null;
  const id = url.searchParams.get("v") ?? url.pathname.split("/").pop() ?? "";
  return /^[\w-]{11}$/.test(id) ? id : "";
};

/** The playlist in a link that has no single song, or null. A song opened from a playlist counts as just that song. */
export const getYouTubePlaylistId = (link: string): string | null => {
  const id = getYouTubeId(link) === "" && parseLink(link)?.searchParams.get("list");
  return id && /^[\w-]{2,64}$/.test(id) ? id : null;
};

/** The queue only stores a link per song, so the title travels in its hash. */
export const youTubeSongUrl = (id: string, title: string) =>
  `https://www.youtube.com/watch?v=${id}#${encodeURIComponent(title)}`;
