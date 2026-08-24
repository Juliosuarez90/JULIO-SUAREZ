import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Óptimo — Argreca",
    short_name: "Óptimo",
    description: "Control de fallas y mantenimiento del área de lavado — Argreca",
    start_url: "/",
    display: "standalone",
    background_color: "#000000",
    theme_color: "#7ac142",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
