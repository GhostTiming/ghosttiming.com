import type { Metadata } from "next";
import Image from "next/image";
import { Big_Shoulders_Display, Montserrat } from "next/font/google";
import { getSiteStats } from "@/lib/site-stats";
import { RaceClock } from "@/components/site/race-clock";
import { RaceMap } from "@/components/site/race-map";
import { FinishLog } from "@/components/site/finish-log";
import { ContactForm } from "@/components/site/contact-form";
import styles from "./home.module.css";

// Refresh the track record from the booking records once an hour.
export const revalidate = 3600;

const display = Big_Shoulders_Display({ subsets: ["latin"], weight: ["600", "800"], variable: "--font-display" });
const body = Montserrat({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });

export const metadata: Metadata = {
  title: "Ghost Timing | Race timing and race-day support for timing companies",
  description:
    "Freelance race timing, scoring and race-day support for timing companies and race producers. Over 1,400 races timed and supported since 2011.",
  alternates: { canonical: "https://ghosttiming.com/" },
  icons: { icon: "/assets/icon_file.png", apple: "/assets/icon_file.png" },
  openGraph: {
    type: "website",
    url: "https://ghosttiming.com/",
    siteName: "Ghost Timing",
    title: "Ghost Timing | The timer behind the timers",
    description: "Freelance race timing, scoring and race-day support since 2011.",
    images: ["/assets/logo-black.png"],
  },
};

const MONTH_YEAR = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function monthYear(month: string) {
  const [y, m] = month.split("-").map(Number);
  return MONTH_YEAR.format(new Date(Date.UTC(y, m - 1, 1)));
}

const SERVICES = [
  {
    title: "Race-day timing",
    body: "On site or remote. Mats, boxes and readers out, splits and finish running, live results up, and a calm hand when a box drops mid-race.",
  },
  {
    title: "Scoring and results",
    body: "Race builds, divisions, age groups and awards checked against the race website before the gun, then results pushed to RunSignup or Race Roster.",
  },
  {
    title: "Overflow and backup",
    body: "A second or third crew lead for stacked weekends, holiday rushes and the morning your usual timer calls in sick.",
  },
  {
    title: "Operations consulting",
    body: "Workflows, checklists, crew training and equipment troubleshooting, so fewer race mornings depend on one person remembering everything.",
  },
];

const STUDY = [
  {
    title: "Race health check",
    body: "Registrations next to the same day last year, event by event, plus your age and gender mix and how it has shifted over the years.",
  },
  {
    title: "Where your runners come from",
    body: "A hometown map, how far people travel, and the nearby towns you're reaching less than you could, so marketing money goes where it works.",
  },
  {
    title: "How you stack up",
    body: "Similar races within 60 miles compared on field size, age mix and entry price, plus the races competing for your weekend.",
  },
  {
    title: "Race deserts",
    body: "Areas with plenty of runners and too few races, for anyone planning a new event or choosing where and when to hold it.",
  },
  {
    title: "Sponsor pitches",
    body: "How your race is growing compared with other races in the area, in a report you can hand straight to a sponsor.",
  },
  {
    title: "Ongoing reports",
    body: "Weekly or monthly updates through registration season, so you can see what's working while there's still time to act on it.",
  },
];

const STEPS = [
  { title: "Tell me about the race", body: "Date, location, distances, and where your team is stretched." },
  { title: "We agree the plan", body: "On site or remote, what I own, what your crew owns, and the hand-offs." },
  { title: "Race day", body: "I work inside your system and your brand. Results go out under your name." },
];

export default async function HomePage() {
  const stats = await getSiteStats();
  const maxType = stats ? Math.max(...stats.types.map((t) => t.count)) : 1;
  const maxYear = stats ? Math.max(...stats.years.map((y) => y.count)) : 1;
  const currentYear = new Date().getFullYear();

  return (
    <div className={`${styles.page} ${display.variable} ${body.variable}`}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={styles.wrap}>
          <a href="#top" className={styles.brand}>
            <Image src="/assets/icon_file.png" alt="" width={34} height={34} unoptimized className={styles.brandMark} />
            <span>Ghost Timing</span>
          </a>
          <nav className={styles.nav} aria-label="Main">
            <a href="#record">Track record</a>
            <a href="#services">Services</a>
            <a href="#studies">Race studies</a>
            <a href="#how">How it works</a>
          </nav>
          <a href="#contact" className={styles.buttonSmall}>
            Request support
          </a>
        </div>
      </header>

      <main id="main">
        <section id="top" className={styles.hero}>
          <div className={`${styles.wrap} ${styles.heroGrid}`}>
            <div className={styles.heroCopy}>
              <h1 className={styles.heroTitle}>The timer behind the timers.</h1>
              <p className={styles.lede}>
                I&apos;m Michelle. Since 2011 I&apos;ve run timing, scoring and race-day support for timing companies
                and race producers, mostly across Florida and the Southeast, on site or remote. When your calendar is
                fuller than your crew, I plug into your setup and keep the finish line clean.
              </p>
              <div className={styles.actions}>
                <a href="#contact" className={styles.buttonPrimary}>
                  Request support
                </a>
                <a href="#record" className={styles.buttonGhost}>
                  See where I&apos;ve worked
                </a>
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
              <p className={styles.clockNote}>Counted live from my booking records.</p>
            </div>
          </div>
        </section>

        {stats ? (
          <section id="record" className={styles.section}>
            <div className={styles.wrap}>
              <div className={styles.sectionHead}>
                <h2>Where I&apos;ve worked</h2>
                <p>
                  Every race below is one I timed or supported for a timing company or race producer. The races belong
                  to my clients, so I only share the kind of race and the month.
                </p>
              </div>

              <RaceMap points={stats.points} />

              <div className={styles.chartGrid}>
                <div>
                  <h3 className={styles.chartTitle}>Kinds of races</h3>
                  <ul className={styles.bars}>
                    {stats.types.map((t) => (
                      <li key={t.type}>
                        <span className={styles.barLabel}>{t.type}</span>
                        <span className={styles.barTrack}>
                          <span className={styles.barFill} style={{ width: `${(t.count / maxType) * 100}%` }} />
                        </span>
                        <span className={styles.barValue}>{t.count}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className={styles.chartTitle}>Races per year</h3>
                  <ol className={styles.columns} aria-label="Races per year">
                    {stats.years.map((y) => (
                      <li key={y.year} title={`${y.year}: ${y.count} races`}>
                        <span className={styles.columnValue}>{y.count}</span>
                        <span className={styles.columnTrack}>
                          <span className={styles.column} style={{ height: `${(y.count / maxYear) * 100}%` }} />
                        </span>
                        <span className={styles.columnYear}>{`'${String(y.year).slice(2)}`}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className={styles.logHead}>
                <h3 className={styles.chartTitle}>The running log</h3>
                <p>Month by month, newest first.</p>
              </div>
              <FinishLog months={stats.months} />
            </div>
          </section>
        ) : null}

        <section id="services" className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <h2>What I do for timing companies</h2>
              <p>
                I work on ChronoTrack and MYLAPS systems and publish to RunSignup and Race Roster. You keep the client
                relationship; I make your race day easier.
              </p>
            </div>
            <dl className={styles.services}>
              {SERVICES.map((s) => (
                <div key={s.title}>
                  <dt>{s.title}</dt>
                  <dd>{s.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="studies" className={styles.section}>
          <div className={`${styles.wrap} ${styles.studyGrid}`}>
            <div className={styles.sectionHead}>
              <h2>Race and market studies</h2>
              <p>
                Want to know how your race is really doing, or where a new one would fill up? I turn live registration
                numbers and years of public race results into plain-English reports for race directors, new-event
                planners and sponsors.
              </p>
              <p>
                Every finding comes with what it means, why it matters and one clear next step. Each report names its
                sources and explains its method, and none of them include runner names or personal details.
              </p>
              <a href="#contact" className={styles.buttonSmall}>
                Ask about a race study
              </a>
            </div>
            <dl className={styles.studyList}>
              {STUDY.map((s) => (
                <div key={s.title}>
                  <dt>{s.title}</dt>
                  <dd>{s.body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="how" className={`${styles.section} ${styles.sectionAlt}`}>
          <div className={styles.wrap}>
            <div className={styles.sectionHead}>
              <h2>How working together goes</h2>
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
              Putting on your own race and need full event production? I work with{" "}
              <a href="/event-organizers.html">Run 4 a Cause</a> for that.
            </p>
          </div>
        </section>

        <section id="contact" className={styles.section}>
          <div className={`${styles.wrap} ${styles.contactGrid}`}>
            <div className={styles.sectionHead}>
              <h2>Need a timer or a race study?</h2>
              <p>
                Send the date and what you need. I&apos;ll reply with availability, usually within a day. You can also
                email <a href="mailto:info@ghosttiming.com">info@ghosttiming.com</a>.
              </p>
            </div>
            <ContactForm />
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <p>© {currentYear} Ghost Timing &amp; Race Support</p>
          <nav aria-label="Footer">
            <a href="#record">Track record</a>
            <a href="#contact">Request support</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
