/**
 * Resolves API and WS base URLs.
 *
 * If NEXT_PUBLIC_API_URL / NEXT_PUBLIC_WS_URL are set, uses those (explicit mode).
 * Otherwise, derives from window.location (same-origin mode, for Caddy reverse proxy).
 */

const isLoopback = (hostname: string) => hostname === "localhost" || hostname === "127.0.0.1";

/**
 * In local dev the server hands out localhost URLs. On a phone those point at the phone itself,
 * so swap in the host the page was loaded from.
 */
export function toReachableUrl(url: string): string {
  if (typeof window === "undefined" || isLoopback(window.location.hostname)) return url;
  const parsed = new URL(url);
  if (!isLoopback(parsed.hostname)) return url;
  return url.replace(parsed.hostname, window.location.hostname);
}

/** Room link to share. Drops the query string because it can hold admin and creator secrets. */
export function getInviteUrl(): string {
  if (typeof window === "undefined") return "";
  const url = new URL(window.location.pathname, window.location.origin);
  if (isLoopback(url.hostname) && process.env.NEXT_PUBLIC_LAN_HOST) {
    url.hostname = process.env.NEXT_PUBLIC_LAN_HOST;
  }
  return url.toString();
}

/** Links that open a chat or mail app with the invite written out. */
export function getShareTargets(roomId: string, url: string) {
  const text = encodeURIComponent(`Listen with me on PlayTogether, room ${roomId}`);
  const link = encodeURIComponent(url);
  return [
    { label: "WhatsApp", href: `https://wa.me/?text=${text}%0A${link}` },
    { label: "Telegram", href: `https://t.me/share/url?url=${link}&text=${text}` },
    { label: "Email", href: `mailto:?subject=${text}&body=${link}` },
  ];
}

let cached: { apiUrl: string; wsUrl: string } | null = null;

function resolve(): { apiUrl: string; wsUrl: string } {
  if (cached) return cached;

  const envApi = process.env.NEXT_PUBLIC_API_URL;
  const envWs = process.env.NEXT_PUBLIC_WS_URL;

  if (envApi && envWs) {
    cached = { apiUrl: toReachableUrl(envApi), wsUrl: toReachableUrl(envWs) };
  } else if (typeof window !== "undefined") {
    const { protocol, host } = window.location;
    const isSecure = protocol === "https:";
    cached = {
      apiUrl: `${protocol}//${host}`,
      wsUrl: `${isSecure ? "wss" : "ws"}://${host}/ws`,
    };
  } else {
    // SSR fallback — don't cache empty strings so client can resolve properly after hydration
    return { apiUrl: "", wsUrl: "" };
  }

  return cached;
}

export function getApiUrl(): string {
  return resolve().apiUrl;
}

export function getWsUrl(): string {
  return resolve().wsUrl;
}
