import type { NextConfig } from "next";
import { networkInterfaces } from "os";

// Lets invites opened from localhost point phones at this computer instead of at themselves.
// shortcut: takes the first LAN address at startup, make it configurable if a VPN or virtual adapter wins.
const lanIp =
  process.env.NODE_ENV === "development"
    ? Object.values(networkInterfaces())
        .flat()
        .find((address) => address?.family === "IPv4" && !address.internal)?.address
    : undefined;
// YouTube refuses most music videos on pages opened by bare IP. sslip.io is a public DNS service that turns this name back into that IP.
const lanHost = lanIp && `${lanIp.replaceAll(".", "-")}.sslip.io`;

const nextConfig: NextConfig = {
  reactCompiler: true,
  env: { NEXT_PUBLIC_LAN_HOST: lanHost ?? "" },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "i.scdn.co",
      },
      {
        protocol: "https",
        hostname: "is1-ssl.mzstatic.com",
      },
      {
        protocol: "https",
        hostname: "lastfm.freetls.fastly.net",
      },
      {
        protocol: "https",
        hostname: "static.qobuz.com",
      },
      {
        protocol: "https",
        hostname: "i.ytimg.com",
      },
    ],
  },
  // This is required to support PostHog trailing slash API requests
  skipTrailingSlashRedirect: true,
  // 10.0.0.* lets phones on the local network load dev resources
  allowedDevOrigins: ["local.beatsync.gg", "10.0.0.*", ...(lanIp && lanHost ? [lanIp, lanHost] : [])],
};

export default nextConfig;
