import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SWMS Kapal",
    short_name: "SWMS Kapal",
    description:
      "Smart Warehouse Management System untuk kapal eksplorasi.",
    lang: "id",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f172a",
    icons: [],
  };
}
