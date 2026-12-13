import Link from "next/link";
import { getSiteStats } from "@/lib/site-stats";
import { RaceClock } from "@/components/site/race-clock";
import { Cards, CtaBand, Faq, JsonLd, Prose, Section } from "@/components/site/shell";
import { businessSchema, pageMeta, type FaqItem } from "@/lib/site";
import styles from "../home.module.css";

// Refresh the track record from the booking records once an hour.
export const revalidate = 3600;

export const metadata = pageMeta({
  title: "Ghost Timing | Race timing for 5Ks, half marathons and triathlons",
  description:
    "Chip timing, scoring and live results from a race timer with more than 1,400 races since 2011. Based in Orlando, Florida and timing races nationwide.",
  path: "/",
});

const MONTH_YEAR = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function monthYear(month: string) {
  const [y, m] = month.split("-").map(Number);
  return MONTH_YEAR.format(new Date(Date.UTC(y, m - 1, 1)));
}

const WAYS = [
  {
    href: "/race-timing",
    title: "I'm putting on a race",
    body: "Chip timing, scoring, live results and awards for your 5K, half marathon, triathlon or anything in between.",
    more: "Race timing",
  },
  {
    href: "/for-timing-companies",
    title: "I run a timing company",
    body: "An experienced timer for stacked weekends and peak dates, on-site or remote, working inside your systems and under your name.",
    more: "Timing support",
  },
  {
    href: "/consulting",
    title: "I want to time better",
    body: "Race-day workflows, equipment setup and custom software, drawn from what has held up across more than a thousand races.",
    more: "Operations consulting",
  },
];

const INCLUDED = [
  {
    title: "A scoring build checked before race day",
    body: "Divisions, age groups, awards and start times are set up and compared against your race website, so what you promised runners is what gets scored.",
  },
  {
    title: "A registration check",
    body: "Duplicate bibs, missing ages and double registrations get caught while there's still time to fix them, not at the awards table.",
  },
  {
    title: "Live results",
    body: "Results post to RunSignup or Race Roster as runners finish, so nobody is waiting on a printout.",
  },
  {
    title: "Awards you can hand out",
    body: "Overall and age group winners, verified with start and finish reads before they reach your announcer.",
  },
];

const FAQ: FaqItem[] = [
  {
    q: "What kinds of races do you time?",
    a: "Mostly road races: 5Ks, 10Ks, half marathons and marathons. I also time triathlons, duathlons, relays, trail races, turkey trots, stair climbs and obstacle events.",
  },
  {
    q: "Where do you time races?",
    a: "I'm based in Orlando and most of my races are in Central Florida. I've timed and supported races in 18 states, and I time races remotely anywhere in the country.",
  },
  {
    q: "How far ahead should I book a race timer?",
    a: "As soon as you have a date. Thanksgiving morning and the busiest spring and fall weekends fill first, often months out.",
  },
  {
    q: "How much does race timing cost?",
    a: "It depends on your field size, how many distances and timing points you have, and whether I'm on-site or remote. Send me those details and I'll quote your race.",
  },
];

export default async function HomePage() {
  const stats = await getSiteStats();
  const currentYear = new Date().getFullYear();
  const total = stats ? stats.events.toLocaleString("en-US") : "1,400";
  const states = stats?.states ?? 18;

  return (
    <>
      <JsonLd data={businessSchema()} />
      <section className={styles.hero}>
        <div className={`${styles.wrap} ${styles.heroGrid}`}>
          <div className={styles.heroCopy}>
            <h1 className={styles.heroTitle}>Race timing, handled.</h1>
            <p className={styles.lede}>
              Hi, I&apos;m Michelle! I&apos;m a race timer based in Orlando, Florida. Since 2011 I&apos;ve timed and
              supported more than {stats ? total : "1,400"} races in {states} states. I take care of chip timing,
              scoring, live results and awards so you can focus on everything else race morning throws at you.
            </p>
            <div className={styles.actions}>
              <Link href="/contact" className={styles.buttonPrimary}>
                Tell me about your race
              </Link>
              <Link href="/race-timing" className={styles.buttonGhost}>
                What&apos;s included
              </Link>
            </div>
          </div>

          <div className={styles.clock} aria-labelledby="clock-label">
            <p id="clock-label" className={styles.clockLabel}>
              Races timed and supported
            </p>
            {stats ? <RaceClock value={stats.events} /> : <span className={styles.clockDigits}>1,400+</span>}
            {stats ? (
              <dl className={styles.splits}>
                <div>
                  <dt>Since</dt>
                  <dd>{monthYear(stats.firstMonth)}</dd>
                </div>
                <div>
                  <dt>States</dt>
                  <dd>{stats.states}</dd>
                </div>
                <div>
                  <dt>Cities</dt>
                  <dd>{stats.cities}</dd>
                </div>
                <div>
                  <dt>{currentYear} so far</dt>
                  <dd>{stats.years.find((y) => y.year === currentYear)?.count ?? 0}</dd>
                </div>
              </dl>
            ) : null}
            <p className={styles.clockNote}>
              <Link href="/track-record">See the full track record</Link>
            </p>
          </div>
        </div>
      </section>

      <Section alt>
        <div className={styles.sectionHead}>
          <h2>How can I help?</h2>
        </div>
        <Cards items={WAYS} />
      </Section>

      <Section>
        <div className={styles.sectionHead}>
          <h2>What race timing with me looks like</h2>
          <p>
            Most timing problems start days before the race, in the registration data and the scoring setup. So
            that&apos;s where I start too.
          </p>
        </div>
        <dl className={styles.services}>
          {INCLUDED.map((s) => (
            <div key={s.title}>
              <dt>{s.title}</dt>
              <dd>{s.body}</dd>
            </div>
          ))}
        </dl>
        <Prose>
          <p>
            Racing outside Florida? <Link href="/race-timing/remote">Remote race timing</Link> covers you anywhere in
            the country. Wondering what it costs? Here&apos;s <Link href="/race-timing/cost">how race timing is priced</Link>.
          </p>
        </Prose>
      </Section>

      <Section alt>
        <div className={`${styles.studyGrid}`}>
          <div className={styles.sectionHead}>
            <h2>Race and market studies</h2>
            <p>
              Ever wonder how your race is really tracking against last year, or where a new event would actually fill
              up? I combine live registration data with years of race results to give race directors, new-event
              planners and sponsors a clear picture of their market.
            </p>
            <Link href="/race-studies" className={styles.buttonSmall}>
              See what a study covers
            </Link>
          </div>
          <div className={styles.runVibes}>
            <h2 id="run-vibes-heading">Run Vibes</h2>
            <p>
              I built Run Vibes to answer the question a race listing never does: who is this race for? It covers
              thousands of upcoming races with the feel of the day and, where past results exist, who shows up and how
              the field usually finishes. The same data sits behind my race studies.
            </p>
            <div className={styles.runVibesLinks}>
              <a href="https://getrunvibes.com" className={styles.buttonSmall}>
                Find a race on Run Vibes
              </a>
              <a href="https://getrunvibes.com/races">Races by state</a>
            </div>
          </div>
        </div>
      </Section>

      <Section>
        <div className={styles.sectionHead}>
          <h2>Straight answers for race directors</h2>
        </div>
        <Cards
          items={[
            {
              href: "/guides/gun-time-vs-chip-time",
              title: "Gun time vs chip time",
              body: "What each one measures and which to use for overall and age group awards.",
              more: "Read the guide",
            },
            {
              href: "/guides/what-your-race-timer-needs",
              title: "What your timer needs from you",
              body: "The short list of details that make race day go smoothly, and when to send them.",
              more: "Read the guide",
            },
            {
              href: "/guides/race-awards-and-age-groups",
              title: "Setting up awards and age groups",
              body: "How to structure awards so they're fair, easy to score and quick to hand out.",
              more: "Read the guide",
            },
          ]}
        />
      </Section>

      <Section alt>
        <Faq items={FAQ} />
      </Section>

      <CtaBand />
    </>
  );
}
