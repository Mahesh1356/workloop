import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Workloop",
    short_name: "Workloop",
    description: "Boards, sprints, milestones and docs for your team.",
    start_url: "/my-work",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#1E2A5A",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
