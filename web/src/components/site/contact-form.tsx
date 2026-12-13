"use client";

import { useEffect, useRef, useState } from "react";
import styles from "@/app/home.module.css";
import site from "@/app/site.module.css";

const NEEDS = [
  { value: "race-timing", label: "Timing for my race" },
  { value: "timing-support", label: "Timing support for my timing company" },
  { value: "consulting", label: "Operations consulting" },
  { value: "race-study", label: "A race study" },
  { value: "other", label: "Something else" },
];

type Status = { tone: "idle" | "busy" | "error" | "done"; text: string; mailto?: string };

const EMAIL = "info@ghosttiming.com";

export function ContactForm({ initialNeed }: { initialNeed?: string }) {
  const defaultNeed = NEEDS.some((n) => n.value === initialNeed) ? initialNeed : "race-timing";
  const startedAt = useRef("");
  const [status, setStatus] = useState<Status>({ tone: "idle", text: "" });

  useEffect(() => {
    startedAt.current = String(Date.now());
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    if (!value("name") || !value("email") || !value("message")) {
      setStatus({ tone: "error", text: "Add your name, email and a short note so I can reply." });
      return;
    }
    // If sending fails on our side, hand the visitor an email link with what they typed so nothing is lost.
    const needLabel = NEEDS.find((n) => n.value === value("need"))?.label ?? "";
    const fallback = `mailto:${EMAIL}?subject=${encodeURIComponent(`Ghost Timing inquiry${needLabel ? `: ${needLabel}` : ""}`)}&body=${encodeURIComponent(
      [
        value("message"),
        "",
        `Name: ${value("name")}`,
        value("phone") ? `Phone: ${value("phone")}` : "",
        value("eventDate") ? `Race date: ${value("eventDate")}` : "",
        value("eventLocation") ? `Where: ${value("eventLocation")}` : "",
      ]
        .filter((line, i) => i < 2 || line)
        .join("\n"),
    )}`;
    setStatus({ tone: "busy", text: "Sending…" });
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: value("name"),
          email: value("email"),
          phone: value("phone"),
          need: NEEDS.find((n) => n.value === value("need"))?.label ?? "",
          eventDate: value("eventDate"),
          eventLocation: value("eventLocation"),
          message: value("message"),
          website: value("website"),
          formStartedAt: startedAt.current,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status >= 500) {
          setStatus({ tone: "error", text: "That didn't go through on my end.", mailto: fallback });
          return;
        }
        setStatus({
          tone: "error",
          text: typeof result?.error === "string" ? result.error : "That didn't go through. Check the fields and send again.",
        });
        return;
      }
      form.reset();
      startedAt.current = String(Date.now());
      setStatus({ tone: "done", text: "Sent. I'll reply to the email you gave, usually within a day." });
    } catch {
      setStatus({ tone: "error", text: "That didn't go through.", mailto: fallback });
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <label className={styles.field}>
        <span>Name</span>
        <input name="name" autoComplete="name" required />
      </label>
      <label className={styles.field}>
        <span>Email</span>
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label className={styles.field}>
        <span>Phone, if you&apos;d rather talk</span>
        <input name="phone" type="tel" autoComplete="tel" />
      </label>
      <label className={styles.field}>
        <span>How can I help?</span>
        <select name="need" defaultValue={defaultNeed} className={site.select}>
          {NEEDS.map((n) => (
            <option key={n.value} value={n.value}>
              {n.label}
            </option>
          ))}
        </select>
      </label>
      <div className={styles.fieldPair}>
        <label className={styles.field}>
          <span>Race date</span>
          <input name="eventDate" type="date" />
        </label>
        <label className={styles.field}>
          <span>Where</span>
          <input name="eventLocation" placeholder="City, state" />
        </label>
      </div>
      <label className={styles.field}>
        <span>Tell me about it</span>
        <textarea name="message" rows={5} required />
      </label>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className={styles.trap} aria-hidden />
      <button type="submit" className={styles.buttonPrimary} disabled={status.tone === "busy"}>
        {status.tone === "busy" ? "Sending…" : "Send request"}
      </button>
      <p className={styles.formStatus} data-tone={status.tone} aria-live="polite">
        {status.text}
        {status.mailto ? (
          <>
            {" "}
            <a href={status.mailto}>Send it as an email instead</a>, with everything you typed already filled in.
          </>
        ) : null}
      </p>
    </form>
  );
}
