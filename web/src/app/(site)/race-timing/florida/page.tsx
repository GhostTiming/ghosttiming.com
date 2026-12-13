import Link from "next/link";
import { getSiteStats } from "@/lib/site-stats";
import { CtaBand, Faq, JsonLd, PageHero, Prose, Section } from "@/components/site/shell";
import { pageMeta, serviceSchema, type FaqItem } from "@/lib/site";
import site from "../../../site.module.css";

export const revalidate = 3600;

const TITLE = "Race timing in Orlando and Central Florida";
const DESCRIPTION =
  "On-site chip timing, scoring and live results for races in Orlando, Daytona Beach and across Florida, from a Central Florida native who has timed here since 2011.";

export const metadata = pageMeta({ title: `${TITLE} | Ghost Timing`, description: DESCRIPTION, path: "/race-timing/florida" });

const FAQ: FaqItem[] = [
  {
    q: "Which parts of Florida do you time races in?",
    a: "Mostly Central Florida: the Orlando area, Daytona Beach, the Space Coast and the towns in between. I travel across the rest of the state for the right race, and time remotely where that makes more sense.",
  },
  {
    q: "When is the busiest time for race timing in Florida?",
    a: "Thanksgiving morning is the single busiest day of the year, and October through April is race season. If your date falls in that window, reach out early.",
  },
  {
    q: "Can you time more than one race on the same morning?",
    a: "Yes. On peak mornings I score several races at once, each with its own crew on-site.",
  },
];

export default async function FloridaPage() {
  const stats = await getSiteStats();
  // city_counts has one row per rounded coordinate, so a city can appear more than once. Combine by name.
  const byCity = new Map<string, number>();
  for (const p of stats?.points ?? []) {
    if (p.label.endsWith(", FL")) byCity.set(p.label, (byCity.get(p.label) ?? 0) + p.events);
  }
  const florida = Array.from(byCity, ([label, events]) => ({ label, events })).sort((a, b) => b.events - a.events);
  const floridaTotal = florida.reduce((sum, p) => sum + p.events, 0);
  const top = florida.slice(0, 12);

  return (
    <>
      <JsonLd data={serviceSchema({ name: "Race timing in Florida", description: DESCRIPTION, path: "/race-timing/florida", areaServed: "Florida" })} />
      <PageHero
        crumbs={[
          { name: "Race timing", path: "/race-timing" },
          { name: "Florida", path: "/race-timing/florida" },
        ]}
        title={TITLE}
        answer={
          <>
            I&apos;m based in Orlando and time races on-site across Central Florida.
            {floridaTotal > 0 ? (
              <>
                {" "}
                Since 2011 I&apos;ve timed and supported {floridaTotal.toLocaleString("en-US")} races in{" "}
                {florida.length} Florida cities.
              </>
            ) : (
              <> I&apos;ve been timing here since 2011.</>
            )}
          </>
        }
      />

      {top.length > 0 ? (
        <Section alt>
          <Prose>
            <h2>Where I&apos;ve timed in Florida</h2>
            <p>Races timed and supported by city.</p>
          </Prose>
          <ul className={site.cityList}>
            {top.map((p) => (
              <li key={p.label}>
                <span>{p.label.replace(", FL", "")}</span>
                <span>{p.events}</span>
              </li>
            ))}
          </ul>
          <Prose>
            <p>
              The full map is on my <Link href="/track-record">track record</Link>.
            </p>
          </Prose>
        </Section>
      ) : null}

      <Section>
        <Prose>
          <h2>Timing a race here is its own thing</h2>
          <p>
            I grew up in Central Florida and I&apos;ve spent a lot of early mornings at its start lines. A few things I
            plan around for every race here:
          </p>
          <ul>
            <li>
              <strong>Early starts.</strong> Heat pushes most start times to sunrise or before, so setup happens in the
              dark and needs to be finished well ahead of the first runner.
            </li>
            <li>
              <strong>Weather.</strong> Storms move through fast. Equipment is set up to keep recording through rain,
              and I plan with you for a delayed start before it&apos;s needed.
            </li>
            <li>
              <strong>Crowded calendars.</strong> From October through April there are races most weekends, and
              Thanksgiving morning has more turkey trots than timers. Dates go early.
            </li>
          </ul>
          <p>
            Everything in my <Link href="/race-timing">race timing service</Link> applies here: scoring setup,
            registration check, live results and awards.
          </p>
        </Prose>
      </Section>

      <Section alt>
        <Faq items={FAQ} />
      </Section>

      <CtaBand need="race-timing" />
    </>
  );
}
