import type { Metadata } from "next";

export const SITE_URL = "https://ghosttiming.com";
export const SITE_NAME = "Ghost Timing";
export const CONTACT_EMAIL = "info@ghosttiming.com";

export type Crumb = { name: string; path: string };
export type FaqItem = { q: string; a: string };

/** Every public, indexable page. Drives the sitemap; keep crew-only pages out. */
export const PUBLIC_PATHS = [
  "/",
  "/race-timing",
  "/race-timing/florida",
  "/race-timing/remote",
  "/race-timing/cost",
  "/for-timing-companies",
  "/consulting",
  "/race-studies",
  "/track-record",
  "/guides",
  "/guides/gun-time-vs-chip-time",
  "/guides/what-your-race-timer-needs",
  "/guides/race-awards-and-age-groups",
  "/contact",
  "/privacy",
];

export function pageMeta({ title, description, path }: { title: string; description: string; path: string }): Metadata {
  const url = `${SITE_URL}${path === "/" ? "/" : path}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      siteName: SITE_NAME,
      title,
      description,
      images: [`${SITE_URL}/assets/logo-black.png`],
    },
    twitter: { card: "summary", title, description },
  };
}

const PERSON = {
  "@type": "Person",
  "@id": `${SITE_URL}/#michelle`,
  name: "Michelle",
  jobTitle: "Race timer",
  worksFor: { "@id": `${SITE_URL}/#business` },
};

export function businessSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    "@id": `${SITE_URL}/#business`,
    name: "Ghost Timing & Race Support",
    alternateName: SITE_NAME,
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/assets/logo-black.png`,
    image: `${SITE_URL}/assets/logo-black.png`,
    email: CONTACT_EMAIL,
    foundingDate: "2011",
    founder: PERSON,
    description:
      "Race timing, scoring and results for 5Ks, half marathons, triathlons and other endurance events, plus timing support and operations consulting for timing companies.",
    areaServed: [
      { "@type": "City", name: "Orlando", containedInPlace: { "@type": "State", name: "Florida" } },
      { "@type": "State", name: "Florida" },
      { "@type": "Country", name: "United States" },
    ],
    knowsAbout: [
      "Race timing",
      "Chip timing",
      "Race scoring and results",
      "Remote race timing",
      "ChronoTrack",
      "MYLAPS",
      "RunSignup RaceDay Scoring",
      "Race Roster",
    ],
  };
}

export function serviceSchema({ name, description, path, areaServed }: { name: string; description: string; path: string; areaServed?: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name,
    description,
    url: `${SITE_URL}${path}`,
    serviceType: name,
    provider: { "@id": `${SITE_URL}/#business` },
    areaServed: areaServed ?? "United States",
  };
}

export function faqSchema(items: FaqItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

export function crumbSchema(crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [{ name: "Home", path: "/" }, ...crumbs].map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: `${SITE_URL}${c.path}`,
    })),
  };
}

export function articleSchema({ title, description, path, updated }: { title: string; description: string; path: string; updated: string }) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    description,
    url: `${SITE_URL}${path}`,
    dateModified: updated,
    datePublished: updated,
    author: PERSON,
    publisher: { "@id": `${SITE_URL}/#business` },
  };
}
