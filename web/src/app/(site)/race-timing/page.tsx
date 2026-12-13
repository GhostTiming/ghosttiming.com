import Link from "next/link";
import { getSiteStats } from "@/lib/site-stats";
import { Cards, CtaBand, Faq, JsonLd, PageHero, Section } from "@/components/site/shell";
import { pageMeta, serviceSchema, type FaqItem } from "@/lib/site";
import styles from "../../home.module.css";

export const revalidate = 3600;

const TITLE = "Race timing for 5Ks, half marathons and triathlons";
const DESCRIPTION =
  "Chip timing, scoring, live results and awards for your race, from a timer with more than 1,400 races since 2011. On-site in Florida and remote nationwide.";

export const metadata = pageMeta({ title: `${TITLE} | Ghost Timing`, description: DESCRIPTION, path: "/race-timing" });

const INCLUDED = [
  {
    title: "Chip timing",
    body: "Timing at your start, your finish and any timed points on course, with reads monitored throughout the race so problems get caught while runners are still out there.",
  },
  {
    title: "Scoring setup",
    body: "Divisions, age groups, awards and start times built ahead of race day and checked against your race website.",
  },
  {
    title: "Registration check",
    body: "A scan of your registrations for duplicate bibs, missing or wrong ages and double sign-ups, well before packet pickup.",
  },
  {
    title: "Live results",
    body: "Results posted to RunSignup or Race Roster as runners cross the line.",
  },
  {
    title: "Awards",
    body: "Overall and age group winners verified and ready for your announcer, with open categories flagged if runners are still on course.",
  },
  {
    title: "A post-race summary",
    body: "A short report on your field: finishers, finish times, age groups and how the day broke down, so you know your audience a little better each year.",
  },
];

const STEPS = [
  { title: "Tell me about your race", body: "Date, location, distances, expected field size and how registration is set up." },
  { title: "I build and check the race", body: "Scoring setup, awards and registrations are reviewed before race week. If something on your website doesn't match, you hear from me early." },
  { title: "Race day", body: "Timing, live results and awards. You get one person to ask and a straight answer when you do." },
  { title: "After the finish", body: "Final results, any corrections runners send in and your post-race summary." },
];

const FAQ: FaqItem[] = [
  {
    q: "What does a race timer do?",
    a: "A race timer records every participant's start and finish, turns those reads into results, and produces the award lists. The work starts before race day with the scoring setup and continues afterward with corrections and final results.",
  },
  {
    q: "Do you time small races?",
    a: "Yes. The 5K is by far the race I time most, and a lot of those are small community events.",
  },
  {
    q: "Which registration platforms do you work with?",
    a: "I publish results to RunSignup and Race Roster and work with registration data from either one. If you use something else, send me the details and I'll tell you how it would work.",
  },
  {
    q: "Should awards go by gun time or chip time?",
    a: "I recommend gun time for overall awards, so the first person across the line wins, and chip time for age group awards. Your race, your call, as long as your website says which one you use.",
  },
  {
    q: "Can you time a race outside Florida?",
    a: "Yes. For races beyond a reasonable drive from Orlando I time remotely: the equipment is mailed to you, your crew sets it up and I run scoring and results live from here.",
  },
];

export default async function RaceTimingPage() {
  const stats = await getSiteStats();
  const total = stats ? stats.events.toLocaleString("en-US") : "1,400";
  return (
    <>
      <JsonLd data={serviceSchema({ name: "Race timing", description: DESCRIPTION, path: "/race-timing" })} />
      <PageHero
        crumbs={[{ name: "Race timing", path: "/race-timing" }]}
        title={TITLE}
        answer={
          <>
            I time road races, triathlons and other endurance events: chip timing, scoring, live results and awards.
            I&apos;ve timed and supported more than {total} races since 2011, on-site across Florida and remotely
            anywhere in the country.
          </>
        }
      />

      <Section alt>
        <div className={styles.sectionHead}>
          <h2>What&apos;s included</h2>
        </div>
        <dl className={styles.services}>
          {INCLUDED.map((s) => (
            <div key={s.title}>
              <dt>{s.title}</dt>
              <dd>{s.body}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {stats ? (
        <Section>
          <div className={styles.sectionHead}>
            <h2>Races I time</h2>
            <p>
              By distance and type, across all {total} races. See the map and month-by-month log on my{" "}
              <Link href="/track-record">track record</Link>.
            </p>
          </div>
          <ul className={styles.bars}>
            {stats.types.map((t) => (
              <li key={t.type}>
                <span className={styles.barLabel}>{t.type}</span>
                <span className={styles.barTrack}>
                  <span className={styles.barFill} style={{ width: `${(t.count / Math.max(...stats.types.map((x) => x.count))) * 100}%` }} />
                </span>
                <span className={styles.barValue}>{t.count}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section alt>
        <div className={styles.sectionHead}>
          <h2>How it goes</h2>
        </div>
        <ol className={styles.steps}>
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>
        <p className={styles.organizers}>
          I time races for race directors together with <a href="/event-organizers.html">Run 4 a Cause</a>. They
          bring the equipment and event support and I run your timing, so it all comes from one team.
        </p>
      </Section>

      <Section>
        <Cards
          items={[
            { href: "/race-timing/florida", title: "Florida race timing", body: "On-site timing across Orlando, Daytona Beach and Central Florida.", more: "Where I time" },
            { href: "/race-timing/remote", title: "Remote race timing", body: "Scoring and live results for races anywhere in the country.", more: "How remote works" },
            { href: "/race-timing/cost", title: "What timing costs", body: "What goes into a quote and what to ask any timer before you sign.", more: "How it's priced" },
          ]}
        />
      </Section>

      <Section alt>
        <Faq items={FAQ} />
      </Section>

      <CtaBand need="race-timing" />
    </>
  );
}
