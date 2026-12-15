"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { applyStatsSwitch, claimVisitNumber, sendPulse, shouldTrack } from "@/lib/analytics/client";
import { acquisitionFromLanding, describeClient, isRageClick, scrubLabel, searchTermFromReferrer } from "@/lib/analytics/shared";

const LANDING_KEY = "gt_landing_sent";
const MAX_CLICKS_PER_PAGE = 40;
const MAX_WATCHED_SECTIONS = 40;

function claimLanding(): boolean {
  try {
    if (window.sessionStorage.getItem(LANDING_KEY) === "1") return false;
    window.sessionStorage.setItem(LANDING_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

function zoneOf(node: Element | null): string | null {
  const named = node?.closest("[data-ops-zone]");
  if (named instanceof HTMLElement) return named.dataset.opsZone ?? null;
  return node?.closest("header,nav,main,footer,aside,section")?.tagName.toLowerCase() ?? null;
}

/** A section's name: the page's own name for it, else its first heading. */
function sectionLabel(node: Element): string | null {
  if (!(node instanceof HTMLElement)) return null;
  if (node.dataset.opsZone?.trim()) return scrubLabel(node.dataset.opsZone);
  const named = node.getAttribute("aria-label");
  return scrubLabel(named?.trim() ? named : node.querySelector("h1,h2,h3")?.textContent);
}

/** Wording of a button or link. Never what was typed in a field. */
function controlLabel(control: HTMLElement): string {
  const explicit = control.dataset.opsTrack ?? control.getAttribute("aria-label");
  const text = explicit?.trim() ? explicit : control.textContent;
  return scrubLabel(text) ?? (control instanceof HTMLAnchorElement ? "Link" : "Button");
}

type Outbound = { kind: "email" | "phone" | "external"; host: string | null };

function outboundOf(anchor: HTMLAnchorElement): Outbound | null {
  const href = anchor.getAttribute("href") ?? "";
  if (href.startsWith("mailto:")) return { kind: "email", host: null };
  if (href.startsWith("tel:")) return { kind: "phone", host: null };
  try {
    const url = new URL(anchor.href, window.location.origin);
    if (url.origin === window.location.origin) return null;
    return { kind: "external", host: url.hostname.toLowerCase().replace(/^www\./, "") };
  } catch {
    return null;
  }
}

export function SiteTracker() {
  const pathname = usePathname() || "/";
  const lastPath = useRef<string | null>(null);

  // Page views.
  useEffect(() => {
    applyStatsSwitch(window.location.search);
    if (!shouldTrack() || lastPath.current === pathname) return;
    const previous = lastPath.current;
    lastPath.current = pathname;
    const landing = claimLanding();
    const client = describeClient(navigator.userAgent);
    const acquired = landing
      ? acquisitionFromLanding({
          referrer: document.referrer,
          href: window.location.href,
          origin: window.location.origin,
          userAgent: navigator.userAgent,
        })
      : null;
    const searchTerm = landing ? searchTermFromReferrer(document.referrer) : null;
    const visitNumber = landing ? claimVisitNumber() : null;
    sendPulse({
      eventType: "page_view",
      eventName: "route_view",
      path: pathname,
      refPath: previous,
      label: document.title || pathname,
      metadata: {
        device: client.device,
        browser: client.browser,
        ...(landing ? { landing: true } : {}),
        ...(acquired
          ? {
              channel: acquired.channel,
              ...(acquired.referrerHost ? { referrerHost: acquired.referrerHost } : {}),
              ...(acquired.utmSource ? { utmSource: acquired.utmSource } : {}),
              ...(acquired.utmMedium ? { utmMedium: acquired.utmMedium } : {}),
              ...(acquired.utmCampaign ? { utmCampaign: acquired.utmCampaign } : {}),
            }
          : {}),
        ...(searchTerm ? { searchTerm } : {}),
        ...(visitNumber ? { visitNumber } : {}),
      },
    });
  }, [pathname]);

  // Time on the page while it's in front, how far down it was read and which sections held attention.
  useEffect(() => {
    if (!shouldTrack()) return;
    let unsentMs = 0;
    let maxScroll = 0;
    const sectionMs = new Map<string, number>();
    const visible = new Map<Element, string>();
    const watched = new Set<Element>();
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const label = sectionLabel(entry.target);
                if (entry.isIntersecting && label) visible.set(entry.target, label);
                else visible.delete(entry.target);
              }
            },
            { rootMargin: "-30% 0px -30% 0px", threshold: 0 },
          );
    const watch = () => {
      if (!observer) return;
      for (const node of document.querySelectorAll("main section, main [data-ops-zone], main article")) {
        if (watched.size >= MAX_WATCHED_SECTIONS) break;
        if (watched.has(node)) continue;
        watched.add(node);
        observer.observe(node);
      }
    };
    watch();
    const rescan = window.setTimeout(watch, 2500);
    const readScroll = () => {
      const total = Math.max(document.documentElement.scrollHeight, 1);
      const seen = Math.min(100, Math.round(((window.scrollY + window.innerHeight) / total) * 100));
      if (seen > maxScroll) maxScroll = seen;
    };
    readScroll();
    const tick = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      unsentMs += 1000;
      for (const label of new Set(visible.values())) sectionMs.set(label, (sectionMs.get(label) ?? 0) + 1000);
    }, 1000);
    const flush = () => {
      if (unsentMs < 1000) return;
      const sections = [...sectionMs.entries()]
        .filter(([, ms]) => ms >= 1000)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([label, ms]) => ({ label, ms }));
      sendPulse({
        eventType: "page_leave",
        eventName: "page_time",
        path: pathname,
        metadata: { engagedMs: unsentMs, scrollPct: maxScroll, sections },
      });
      unsentMs = 0;
      sectionMs.clear();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("scroll", readScroll, { passive: true });
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(rescan);
      observer?.disconnect();
      window.removeEventListener("scroll", readScroll);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [pathname]);

  // Clicks, links out, repeated clicking and page errors.
  useEffect(() => {
    if (!shouldTrack()) return;
    let clicksSaved = 0;
    const recent: { at: number; x: number; y: number }[] = [];
    const rageReported = new Set<string>();

    const onClick = (event: MouseEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (!target) return;
      const control = target.closest<HTMLElement>("a,button,[role='button'],summary,label,[data-ops-track]");
      recent.push({ at: Date.now(), x: event.clientX, y: event.clientY });
      if (recent.length > 3) recent.shift();
      const typing = /^(input|textarea|select)$/i.test(target.tagName) || target.isContentEditable;
      if (isRageClick(recent) && !typing) {
        const spot = control ? controlLabel(control) : `Not a button (${zoneOf(target) ?? "page"})`;
        if (!rageReported.has(spot)) {
          rageReported.add(spot);
          sendPulse({ eventType: "ux_issue", eventName: "rage_click", path: pathname, zone: zoneOf(target), label: spot });
        }
      }
      if (!control || typing) return;
      const anchor = control instanceof HTMLAnchorElement ? control : control.closest("a");
      const outbound = anchor instanceof HTMLAnchorElement ? outboundOf(anchor) : null;
      if (outbound) {
        sendPulse({
          eventType: "interaction",
          eventName: `outbound_${outbound.kind}`,
          path: pathname,
          zone: zoneOf(anchor),
          label: controlLabel(anchor as HTMLAnchorElement),
          metadata: outbound.host ? { destHost: outbound.host } : undefined,
        });
        return;
      }
      if (clicksSaved >= MAX_CLICKS_PER_PAGE) return;
      clicksSaved += 1;
      let destPath: string | null = null;
      if (anchor instanceof HTMLAnchorElement) {
        try {
          destPath = new URL(anchor.href, window.location.origin).pathname;
        } catch {
          destPath = null;
        }
      }
      sendPulse({
        eventType: "interaction",
        eventName: "click",
        path: pathname,
        zone: zoneOf(control),
        label: controlLabel(control),
        metadata: destPath ? { destPath } : undefined,
      });
    };

    const onError = (event: ErrorEvent) => {
      const message = event.message || "Page error";
      if (/extension|chrome-extension|moz-extension|ResizeObserver loop/i.test(`${message} ${event.filename ?? ""}`)) return;
      sendPulse({ eventType: "ux_issue", eventName: "client_error", path: pathname, label: message.slice(0, 160) });
    };

    window.addEventListener("click", onClick, true);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("error", onError);
    };
  }, [pathname]);

  return null;
}
