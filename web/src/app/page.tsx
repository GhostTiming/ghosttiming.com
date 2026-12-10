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
    body: "On-site or remote. Full setup, read monitoring throughout the race and live results as athletes finish, backed by years of troubleshooting equipment in the moment.",
  },
  {
    title: "Scoring and results",
    body: "Race builds with divisions, age groups and awards checked against the race website before the start, then results published to RunSignup or Race Roster.",
  },
  {
    title: "Overflow and backup",
    body: "Extra crew lead coverage for stacked weekends and peak dates like Thanksgiving, so you can say yes to more events without stretching your team too thin.",
  },
  {
    title: "Operations consulting",
    body: "Workflows, checklists, crew training and equipment troubleshooting, built from what's actually worked across more than a thousand events.",
  },
];

const STUDY = [
  {
    title: "Race health check",
    body: "Registrations compared to the same day last year, plus your age and gender mix and how it's shifted over time.",
  },
  {
    title: "Where your runners come from",
    body: "Hometowns and travel distance, plus the nearby towns you're under-reaching, so marketing dollars go where they'll actually make a difference.",
  },
  {
    title: "How you stack up",
    body: "Similar races within 60 miles compared on field size, age mix and price, along with the events competing for your race weekend.",
  },
  {
    title: "Race deserts",
    body: "Areas with strong runner populations and few races. A great starting point when you're planning a new event or choosing a date and location.",
  },
  {
    title: "Sponsor pitches",
    body: "Your growth compared to other area races, packaged into a report you can share directly with current or prospective sponsors.",
  },
  {
    title: "Ongoing reports",
    body: "Weekly or monthly updates throughout registration season, so you can adjust while there's still time to move the numbers.",
  },
];

const STEPS = [
  { title: "Tell me about your race", body: "Date, location, distances and where your team needs support." },
  { title: "We build the plan", body: "On-site or remote, with clear ownership between me and your crew." },
  { title: "Race day", body: "I work within your system and your brand, so results go out under your name." },
];

export default async function HomePage() {
  const stats = await getSiteStats();
  const maxType = stats ? Math.max(...stats.types.map((t) => t.count)) : 1;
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
                Hi, I&apos;m Michelle! I&apos;ve been timing and supporting running events since 2011. I partner with
                timing companies and race producers to cover busy race calendars, on-site or remote, and to build the
                systems that keep race day running smoothly.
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
            </div>
          </div>
        </section>

        {stats ? (
          <section id="record" className={styles.section}>
            <div className={styles.wrap}>
              <div className={styles.sectionHead}>
                <h2>Where I&apos;ve worked</h2>
                <p>
                  Every race timed and supported for timing companies and race producers since 2011.
                </p>
              </div>

              <RaceMap points={stats.points} />

              <div className={styles.chartGrid}>
                <div>
                  <h3 className={styles.chartTitle}>Kinds of races*</h3>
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
                  <p className={styles.chartNote}>
                    *Events with more than one distance count toward each one, so a 5K &amp; 10K adds to both.
                  </p>
                </div>
              </div>

              <div className={styles.logHead}>
                <h3 className={styles.chartTitle}>The running log</h3>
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
                I work across ChronoTrack and MYLAPS systems and publish results to RunSignup and Race Roster. You keep
                the client relationship, and I bring the extra capacity and experience behind it.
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
                Ever wonder how your race is really tracking against last year, or where a new event would actually
                fill up? I combine live registration data with years of race results to give race directors, new-event
                planners and sponsors a clear picture of their market.
              </p>
              <p>
                Each finding comes with what it means, why it matters and a recommended next step. Every report lists
                its sources, and none of them include runner names or personal information.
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

        {/* Links to Michelle's race finder (Google visibility step 4b, Dec 10, 2026): plain links, no nofollow, no tracking. */}
        <section id="run-vibes" className={`${styles.section} ${styles.sectionCompact}`} aria-labelledby="run-vibes-heading">
          <div className={styles.wrap}>
            <div className={styles.runVibes}>
              <h2 id="run-vibes-heading">Run Vibes</h2>
              <p>
                I built Run Vibes to answer the question a race listing never does: who is this race for? It covers
                thousands of upcoming races with the feel of the day and, where past results exist, who shows up and
                how the field usually finishes. The same data sits behind my race and market studies.
              </p>
              <div className={styles.runVibesLinks}>
                <a href="https://getrunvibes.com" className={styles.buttonSmall}>
                  Find a race on Run Vibes
                </a>
                <a href="https://getrunvibes.com/races">Races by state</a>
              </div>
            </div>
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
              Producing your own race and need full event support? I work with{" "}
              <a href="/event-organizers.html">Run 4 a Cause</a> on that side, from registration setup through race
              day.
            </p>
          </div>
        </section>

        <section id="contact" className={styles.section}>
          <div className={`${styles.wrap} ${styles.contactGrid}`}>
            <div className={styles.sectionHead}>
              <h2>Need a timer or a race study?</h2>
              <p>
                Send over your date and what you&apos;re looking for, and I&apos;ll follow up within a day. You can also
                reach me at <a href="mailto:info@ghosttiming.com">info@ghosttiming.com</a>.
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
            <a href="https://getrunvibes.com">Run Vibes</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
