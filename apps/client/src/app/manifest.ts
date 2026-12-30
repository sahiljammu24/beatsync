import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PlayTogether",
    short_name: "PlayTogether",
    description:
      "Turn every device into a synchronized speaker. PlayTogether plays the same music on all of them at the same moment. Host a listening party today!",
    start_url: "/",
    display: "standalone",
    background_color: "#120e0d",
    theme_color: "#120e0d",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
