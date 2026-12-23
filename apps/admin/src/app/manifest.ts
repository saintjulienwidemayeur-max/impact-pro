import type { MetadataRoute } from "next";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Installable app (phone, tablet, computer): it opens on the mailbox. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: `${BASE}/`,
    name: "Impact Pro Mail",
    short_name: "IP Mail",
    lang: "fr",
    start_url: `${BASE}/messagerie`,
    scope: `${BASE}/`,
    display: "standalone",
    background_color: "#F2F6F5",
    theme_color: "#0A716A",
    icons: [
      { src: `${BASE}/brand/icon-ip-192.png`, sizes: "192x192", type: "image/png" },
      { src: `${BASE}/brand/icon-ip.png`, sizes: "512x512", type: "image/png" },
    ],
  };
}
