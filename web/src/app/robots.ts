import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

// Crew-only pages are kept out of search by a noindex header (see next.config.mjs).
// They are deliberately not disallowed here, so crawlers can read that header.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/api/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
