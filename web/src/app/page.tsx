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
    body: "On-site or remote. I'll get everything set up, keep an eye on reads the whole race, and have live results up as people cross. And if a box decides to act up mid-race, trust me, I've been there plenty of times.",
  },
  {
    title: "Scoring and results",
    body: "I'll build out the race and check every division, age group and award against the race website before the gun goes off. Then the results go up on RunSignup or Race Roster.",
  },
  {
    title: "Overflow and backup",
    body: "Got three races on the same Saturday? Thanksgiving morning looking a little crazy? I can be your extra crew lead so you don't have to turn anyone away.",
  },
  {
    title: "Operations consulting",
    body: "Checklists, crew training and equipment troubleshooting, basically all the stuff that keeps race morning from depending on one person remembering everything. I'm always happy to share what's worked for me.",
  },
];

const STUDY = [
  {
    title: "Race health check",
    body: "How registrations are tracking compared to this same day last year, plus who's signing up by age and gender.",
  },
  {
    title: "Where your runners come from",
    body: "A hometown map and how far people are traveling to get to you. It also shows the nearby towns you could be reaching but aren't yet, which is super helpful when you're deciding where to spend marketing money.",
  },
  {
    title: "How you stack up",
    body: "How you compare to similar races within 60 miles on size, ages and price, and which other races are going up against you that weekend.",
  },
  {
    title: "Race deserts",
    body: "Spots with lots of runners and not a lot of races. If you're thinking about starting a new event, this is a great place to start.",
  },
  {
    title: "Sponsor pitches",
    body: "Show sponsors how your race is growing compared to others in the area, in a report you can hand right over.",
  },
  {
    title: "Ongoing reports",
    body: "Weekly or monthly updates through registration season, so you can change things up while there's still time.",
  },
];

const STEPS = [
  { title: "Tell me about your race", body: "Send me the date, where it is, the distances and where you could use an extra hand." },
  { title: "We figure out the plan", body: "On-site or remote, and who's covering what between me and your crew." },
  { title: "Race day", body: "I work in your system under your brand, so the results go out with your name on them." },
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
                Hi, I&apos;m Michelle! I&apos;ve been timing races since 2011, and these days a lot of what I do is help
                out timing companies and race producers when there are more races on the calendar than people to time
                them. On-site or remote, I&apos;ll jump right into your setup and make sure your results are right before
                they ever go out.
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
                  Every race on here is one I&apos;ve timed or supported for a timing company or race producer over the
                  years. They&apos;re my clients&apos; races, not mine, so you&apos;ll just see what kind of race it was and
                  the month it happened.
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
                I work on ChronoTrack and MYLAPS and post results to RunSignup and Race Roster. Your clients stay your
                clients. I&apos;m just here to make race day a whole lot easier for you.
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
                Ever wonder how your race is actually doing compared to last year? Or where a new race would really
                fill up? I pull live registration numbers and years of race results together into a report that&apos;s
                easy to read, even if you&apos;re not a numbers person.
              </p>
              <p>
                Everything in it comes with what it means, why it matters and what I&apos;d do next. I always list
                where the data comes from, and there are never any runner names or personal info in there.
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
              Putting on your own race and need someone to handle the whole thing? That&apos;s where{" "}
              <a href="/event-organizers.html">Run 4 a Cause</a> comes in, and I&apos;d love to help you there too.
            </p>
          </div>
        </section>

        <section id="contact" className={styles.section}>
          <div className={`${styles.wrap} ${styles.contactGrid}`}>
            <div className={styles.sectionHead}>
              <h2>Need a timer or a race study?</h2>
              <p>
                Send me the date and what you&apos;re looking for and I&apos;ll get back to you, usually within a day.
                You can always email me too at <a href="mailto:info@ghosttiming.com">info@ghosttiming.com</a>.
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
