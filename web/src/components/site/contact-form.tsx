"use client";

import { useEffect, useRef, useState } from "react";
import { sendPulse, visitId } from "@/lib/analytics/client";
import styles from "@/app/home.module.css";
import site from "@/app/site.module.css";
import {
  ASKS_ABOUT_RACE,
  DISTANCES,
  MESSAGE_REQUIRED,
  NEEDS,
  OWN_EQUIPMENT,
  REGISTRATION,
  SYSTEMS,
  TIMING_MODE,
  needLabel,
  parseNeed,
  type Need,
} from "@/lib/inquiry";

const EMAIL = "info@ghosttiming.com";

type Status =
  | { tone: "idle" | "busy"; text: string }
  | { tone: "error"; text: string; mailto?: string }
  | { tone: "done"; name: string; email: string };

const MESSAGE_LABEL: Record<Need, string> = {
  race_timing: "Anything else I should know?",
  timing_support: "What do you need covered?",
  consulting: "What feels hardest on race day right now?",
  race_study: "What do you want to know?",
  other: "How can I help?",
};

const ORG_LABEL: Record<Need, string> = {
  race_timing: "Race or organization",
  timing_support: "Timing company",
  consulting: "Company or organization",
  race_study: "Race or organization",
  other: "Company or organization",
};

function Choice({ name, options, defaultValue }: { name: string; options: readonly string[]; defaultValue?: string }) {
  return (
    <div className={site.chips}>
      {options.map((option) => (
        <label key={option} className={site.chip}>
          <input type="radio" name={name} value={option} defaultChecked={option === defaultValue} />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
}

function Multi({ name, options }: { name: string; options: readonly string[] }) {
  return (
    <div className={site.chips}>
      {options.map((option) => (
        <label key={option} className={site.chip}>
          <input type="checkbox" name={name} value={option} />
          <span>{option}</span>
        </label>
      ))}
    </div>
  );
}

export function ContactForm({ initialNeed }: { initialNeed?: string }) {
  const startedAt = useRef("");
  const [need, setNeed] = useState<Need>(parseNeed(initialNeed));
  const [status, setStatus] = useState<Status>({ tone: "idle", text: "" });
  const asksAboutRace = ASKS_ABOUT_RACE.includes(need);
  const messageRequired = MESSAGE_REQUIRED.includes(need);

  const formStarted = useRef(false);

  useEffect(() => {
    startedAt.current = String(Date.now());
  }, []);

  function onFirstFocus() {
    if (formStarted.current) return;
    formStarted.current = true;
    sendPulse({
      eventType: "interaction",
      eventName: "form_start",
      path: window.location.pathname,
      label: needLabel(need),
      metadata: { need },
    });
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const values = (key: string) => data.getAll(key).map(String);

    if (!value("name") || !value("email")) {
      setStatus({ tone: "error", text: "Add your name and email so I can reply." });
      return;
    }
    if (messageRequired && !value("message")) {
      setStatus({ tone: "error", text: "Add a short note about what you're looking for." });
      return;
    }

    const payload = {
      need,
      name: value("name"),
      email: value("email"),
      phone: value("phone"),
      organization: value("organization"),
      eventName: value("eventName"),
      eventDate: value("eventDate"),
      location: value("location"),
      message: value("message"),
      details: {
        distances: values("distances"),
        expected_participants: value("expected_participants"),
        registration_platform: value("registration_platform"),
        own_equipment: value("own_equipment"),
        timing_mode: value("timing_mode"),
        systems: values("systems"),
        website: value("raceWebsite"),
      },
      website: value("website"),
      formStartedAt: startedAt.current,
      visitId: visitId(),
      sourcePage: typeof window === "undefined" ? "" : window.location.pathname + window.location.search,
    };

    // If sending fails on my side, the visitor gets an email link with everything already filled in.
    const fallback = `mailto:${EMAIL}?subject=${encodeURIComponent(
      `${needLabel(need)}${payload.eventName ? `: ${payload.eventName}` : ""}`,
    )}&body=${encodeURIComponent(
      [
        payload.message,
        "",
        `Name: ${payload.name}`,
        payload.phone ? `Phone: ${payload.phone}` : null,
        payload.organization ? `Organization: ${payload.organization}` : null,
        payload.eventName ? `Race: ${payload.eventName}` : null,
        payload.eventDate ? `Race date: ${payload.eventDate}` : null,
        payload.location ? `Where: ${payload.location}` : null,
      ]
        .filter((l): l is string => l !== null)
        .join("\n")
        .trim(),
    )}`;

    setStatus({ tone: "busy", text: "Sending…" });
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        setStatus(
          response.status >= 500
            ? { tone: "error", text: "That didn't go through on my end.", mailto: fallback }
            : {
                tone: "error",
                text: typeof result?.error === "string" ? result.error : "That didn't go through. Check the form and try again.",
              },
        );
        return;
      }
      sendPulse({
        eventType: "interaction",
        eventName: "inquiry_sent",
        path: window.location.pathname,
        label: needLabel(need),
        metadata: { need },
      });
      setStatus({ tone: "done", name: payload.name.split(" ")[0] ?? payload.name, email: payload.email });
    } catch {
      setStatus({ tone: "error", text: "That didn't go through.", mailto: fallback });
    }
  }

  if (status.tone === "done") {
    return (
      <div className={site.formDone} role="status">
        <h3>Got it, {status.name}!</h3>
        <p>
          I&apos;ll reply to <strong>{status.email}</strong>, usually within a day. If it&apos;s urgent, you can also
          email <a href={`mailto:${EMAIL}`}>{EMAIL}</a>.
        </p>
      </div>
    );
  }

  return (
    <form className={`${styles.form} ${site.inquiryForm}`} onSubmit={onSubmit} onFocus={onFirstFocus} noValidate data-ops-zone="Contact form">
      <fieldset className={site.fieldset}>
        <legend>What can I help with?</legend>
        <div className={site.needGrid}>
          {NEEDS.map((n) => (
            <label key={n.value} className={site.needCard}>
              <input
                type="radio"
                name="need"
                value={n.value}
                checked={need === n.value}
                onChange={() => setNeed(n.value)}
              />
              <span className={site.needTitle}>{n.label}</span>
              <span className={site.needHint}>{n.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={site.fieldset}>
        <legend>About you</legend>
        <div className={styles.fieldPair}>
          <label className={styles.field}>
            <span>Name</span>
            <input name="name" autoComplete="name" required />
          </label>
          <label className={styles.field}>
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required />
          </label>
        </div>
        <div className={styles.fieldPair}>
          <label className={styles.field}>
            <span>
              Phone <em className={site.optional}>optional</em>
            </span>
            <input name="phone" type="tel" autoComplete="tel" />
          </label>
          <label className={styles.field}>
            <span>
              {ORG_LABEL[need]} <em className={site.optional}>optional</em>
            </span>
            <input name="organization" autoComplete="organization" />
          </label>
        </div>
      </fieldset>

      {asksAboutRace ? (
        <fieldset className={site.fieldset}>
          <legend>{need === "timing_support" ? "About the race you need covered" : "About the race"}</legend>
          <label className={styles.field}>
            <span>Race name</span>
            <input name="eventName" />
          </label>
          <div className={styles.fieldPair}>
            <label className={styles.field}>
              <span>Race date</span>
              <input name="eventDate" type="date" />
            </label>
            <label className={styles.field}>
              <span>Where</span>
              <input name="location" placeholder="City, state" />
            </label>
          </div>

          {need === "race_timing" ? (
            <>
              <div className={styles.field}>
                <span>Distances</span>
                <Multi name="distances" options={DISTANCES} />
              </div>
              <div className={styles.fieldPair}>
                <label className={styles.field}>
                  <span>Expected participants</span>
                  <input name="expected_participants" type="number" inputMode="numeric" min={1} placeholder="Your best guess" />
                </label>
                <label className={styles.field}>
                  <span>Registration</span>
                  <select name="registration_platform" defaultValue="" className={site.select}>
                    <option value="">Choose one</option>
                    {REGISTRATION.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className={styles.field}>
                <span>Do you have your own timing equipment?</span>
                <Choice name="own_equipment" options={OWN_EQUIPMENT} defaultValue="No" />
              </div>
            </>
          ) : null}

          {need === "timing_support" ? (
            <>
              <div className={styles.field}>
                <span>On-site or remote?</span>
                <Choice name="timing_mode" options={TIMING_MODE} defaultValue="Either" />
              </div>
              <div className={styles.field}>
                <span>Your timing system</span>
                <Multi name="systems" options={SYSTEMS} />
              </div>
            </>
          ) : null}

          {need === "race_timing" || need === "race_study" ? (
            <label className={styles.field}>
              <span>
                Race website <em className={site.optional}>optional</em>
              </span>
              <input name="raceWebsite" type="url" inputMode="url" placeholder="https://" />
            </label>
          ) : null}
        </fieldset>
      ) : null}

      <label className={styles.field}>
        <span>
          {MESSAGE_LABEL[need]} {messageRequired ? null : <em className={site.optional}>optional</em>}
        </span>
        <textarea name="message" rows={5} required={messageRequired} />
      </label>

      <input type="text" name="website" tabIndex={-1} autoComplete="off" className={styles.trap} aria-hidden />

      <button type="submit" className={styles.buttonPrimary} disabled={status.tone === "busy"}>
        {status.tone === "busy" ? "Sending…" : "Send"}
      </button>
      <p className={styles.formStatus} data-tone={status.tone} aria-live="polite">
        {status.tone === "error" || status.tone === "busy" || status.tone === "idle" ? status.text : null}
        {status.tone === "error" && status.mailto ? (
          <>
            {" "}
            <a href={status.mailto}>Send it as an email instead</a>, with everything you typed already filled in.
          </>
        ) : null}
      </p>
    </form>
  );
}
