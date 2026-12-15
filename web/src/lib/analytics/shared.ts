/**
 * Rules shared by the browser tracker and /api/ops/pulse.
 *
 * Privacy (Dec 15, 2026):
 * - Nothing a visitor types is recorded. Clicks keep the button or link wording only.
 * - No cookies and no id that follows a person between visits: one random id per
 *   browser tab (a "visit"), plus a visit counter kept on the visitor's own device
 *   so the portal can tell first visits from return visits.
 * - Location is the approximate city, state and country Vercel works out from the
 *   network address. The address itself is never stored.
 */

export const EVENT_TYPES = ["page_view", "page_leave", "interaction", "ux_issue"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const MAX_LABEL_LENGTH = 80;

export function scrubLabel(value: string | null | undefined, max = MAX_LABEL_LENGTH): string | null {
  if (!value) return null;
  const text = value
    .replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, "")
    .replace(/\d{5,}/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, max) : null;
}

export type Acquisition = {
  channel: string;
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  device: string;
  browser: string;
};

const AI_ASSISTANTS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  { name: "ChatGPT", pattern: /chatgpt|openai/ },
  { name: "Perplexity", pattern: /perplexity/ },
  { name: "Claude", pattern: /claude|anthropic/ },
  { name: "Gemini", pattern: /gemini\.google|(^|[^a-z])gemini([^a-z]|$)|bard\.google/ },
  { name: "Copilot", pattern: /copilot/ },
];

const SOURCE_NAMES: Record<string, string> = {
  ig: "Instagram",
  instagram: "Instagram",
  fb: "Facebook",
  facebook: "Facebook",
  google: "Google",
  email: "Email",
  newsletter: "Email",
  linkedin: "LinkedIn",
  runvibes: "Run Vibes",
};

export function describeClient(userAgent: string): { device: string; browser: string } {
  const ua = userAgent || "";
  const device =
    /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))
      ? "Tablet"
      : /Mobi|iPhone|Android/i.test(ua)
        ? "Phone"
        : "Computer";
  let browser = "Other";
  if (/Edg\/|EdgiOS/i.test(ua)) browser = "Edge";
  else if (/Chrome\/|CriOS/i.test(ua)) browser = "Chrome";
  else if (/Firefox\/|FxiOS/i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua)) browser = "Safari";
  return { device, browser };
}

function cleanToken(value: string | null): string | null {
  const trimmed = value?.trim().slice(0, 80);
  return trimmed ? trimmed.replace(/[^\w .+_-]/g, "") || null : null;
}

function titleCase(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function channelFromHost(host: string): string {
  const value = host.toLowerCase();
  if (value.includes("googleadservices") || value.includes("doubleclick")) return "Google Ads";
  if (/(^|\.)google\./.test(value)) return "Google";
  if (value === "bing.com" || value.endsWith(".bing.com")) return "Bing";
  if (value.includes("duckduckgo")) return "DuckDuckGo";
  if (value === "yahoo.com" || value.endsWith(".yahoo.com")) return "Yahoo";
  if (value.includes("getrunvibes")) return "Run Vibes";
  if (value.includes("runsignup")) return "RunSignup";
  if (value.includes("raceentry")) return "RaceEntry";
  if (value.includes("instagram.")) return "Instagram";
  if (value.includes("facebook.") || value === "fb.com" || value.endsWith(".fb.com")) return "Facebook";
  if (value === "t.co" || value === "twitter.com" || value === "x.com") return "X";
  if (value.includes("linkedin.")) return "LinkedIn";
  if (value.includes("reddit.")) return "Reddit";
  if (value.includes("youtube.") || value === "youtu.be") return "YouTube";
  if (value === "mail.google.com" || value.includes("outlook.") || value.startsWith("mail.")) return "Email";
  return value;
}

function externalReferrerHost(referrer: string, origin: string): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    if (url.origin === origin) return null;
    if (url.protocol === "android-app:") return "android app";
    return url.hostname.replace(/^www\./, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

/** Where a visit came from, worked out once on its first page. */
export function acquisitionFromLanding(input: {
  referrer: string;
  href: string;
  origin: string;
  userAgent: string;
}): Acquisition {
  const client = describeClient(input.userAgent);
  let page: URL;
  try {
    page = new URL(input.href);
  } catch {
    return { channel: "Direct", referrerHost: null, utmSource: null, utmMedium: null, utmCampaign: null, ...client };
  }
  const utmSource = cleanToken(page.searchParams.get("utm_source"));
  const utmMedium = cleanToken(page.searchParams.get("utm_medium"));
  const utmCampaign = cleanToken(page.searchParams.get("utm_campaign"));
  const referrerHost = externalReferrerHost(input.referrer, input.origin);

  const assistantText = `${utmSource ?? ""} ${referrerHost ?? ""}`.toLowerCase();
  const assistant = AI_ASSISTANTS.find((a) => a.pattern.test(assistantText))?.name ?? null;

  let channel = "Direct";
  if (assistant) channel = assistant;
  else if (utmSource) channel = SOURCE_NAMES[utmSource.toLowerCase()] ?? titleCase(utmSource);
  else if (page.searchParams.has("gclid") || page.searchParams.has("gad_source")) channel = "Google Ads";
  else if (page.searchParams.has("msclkid")) channel = "Microsoft Ads";
  else if (page.searchParams.has("fbclid")) channel = "Facebook";
  else if (referrerHost) channel = channelFromHost(referrerHost);

  return { channel, referrerHost, utmSource, utmMedium, utmCampaign, ...client };
}

/** The words someone searched, when the search engine passes them (Google almost never does). */
export function searchTermFromReferrer(referrer: string | null | undefined): string | null {
  if (!referrer) return null;
  try {
    const url = new URL(referrer);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const param = /(^|\.)yahoo\.com$/.test(host)
      ? "p"
      : /(^|\.)(bing\.com|duckduckgo\.com|ecosia\.org|brave\.com)$|(^|\.)google\.[a-z.]+$/.test(host)
        ? "q"
        : null;
    return param ? scrubLabel(url.searchParams.get(param)?.toLowerCase()) : null;
  } catch {
    return null;
  }
}

/** Three quick clicks on one spot: something there didn't do what the visitor expected. */
export function isRageClick(recent: readonly { at: number; x: number; y: number }[], windowMs = 900, radius = 30): boolean {
  if (recent.length < 3) return false;
  const last3 = recent.slice(-3);
  const [a, , c] = last3;
  if (c.at - a.at > windowMs) return false;
  return last3.every((click) => Math.abs(click.x - c.x) <= radius && Math.abs(click.y - c.y) <= radius);
}

/** Automated browsers and preview fetchers. They run scripts too. */
export const BOT_USER_AGENT =
  /bot|crawler|spider|crawling|headless|lighthouse|pagespeed|preview|python|curl|wget|httpclient|scrapy|phantom|puppeteer|playwright|selenium/i;
