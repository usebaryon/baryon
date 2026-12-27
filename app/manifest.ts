import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: "BARYON",
    short_name: "BARYON",
    description: "Three agents, one stock vault on Robinhood Chain. They can trade. Only you can withdraw.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#07090c",
    theme_color: "#07090c",
    categories: ["finance"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Your vault", url: "/app", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Daily brief", url: "/brief", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Practice vault", url: "/demo", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Desk status", url: "/status", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
