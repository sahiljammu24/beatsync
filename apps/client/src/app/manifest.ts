import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "PlayTogether",
    short_name: "PlayTogether",
    description:
      "Turn every device into a synchronized speaker. PlayTogether plays the same music on all of them at the same moment. Host a listening party today!",
    start_url: "/",
    display: "standalone",
    background_color: "#202020",
    theme_color: "#202020",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
