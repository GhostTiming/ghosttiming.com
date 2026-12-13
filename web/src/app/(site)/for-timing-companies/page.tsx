import Link from "next/link";
import { CtaBand, Faq, JsonLd, PageHero, Section } from "@/components/site/shell";
import { pageMeta, serviceSchema, type FaqItem } from "@/lib/site";
import styles from "../../home.module.css";

const TITLE = "Timing support for timing companies";
const DESCRIPTION =
  "An experienced freelance race timer for overflow weekends, peak dates and remote scoring. ChronoTrack and MYLAPS, RunSignup and Race Roster, under your brand.";

export const metadata = pageMeta({ title: `${TITLE} | Ghost Timing`, description: DESCRIPTION, path: "/for-timing-companies" });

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
    title: "Remote scoring",
    body: "Your crew handles the equipment and I score from here. It's the simplest way to add a race to a morning when every timer you have is already out.",
  },
];

const STEPS = [
  { title: "Tell me about the race", body: "Date, location, distances and where your team needs support." },
  { title: "We build the plan", body: "On-site or remote, with clear ownership between me and your crew." },
  { title: "Race day", body: "I work within your system and your brand, so results go out under your name." },
];

const FAQ: FaqItem[] = [
  {
    q: "Which timing systems do you work with?",
    a: "ChronoTrack and MYLAPS hardware, with scoring in RunSignup's RaceDay Scoring or The Race Director and results published to RunSignup or Race Roster.",
  },
  {
    q: "Who keeps the client relationship?",
    a: "You do. I work under your brand, your race director hears from your company, and results go out under your name.",
  },
  {
    q: "Can you cover a race with short notice?",
    a: "Sometimes. Remote scoring is the easiest to fit in late. For on-site coverage on peak dates, earlier is better.",
  },
];

export default function TimingCompaniesPage() {
  return (
    <>
      <JsonLd data={serviceSchema({ name: "Timing support for timing companies", description: DESCRIPTION, path: "/for-timing-companies" })} />
      <PageHero
        crumbs={[{ name: "Timing companies", path: "/for-timing-companies" }]}
        title={TITLE}
        answer={
          <>
            I&apos;m a freelance race timer who works behind other timing companies and race producers: overflow
            weekends, peak dates and remote scoring. You keep the client relationship, and I bring the extra capacity
            and experience behind it.
          </>
        }
      />

      <Section alt>
        <div className={styles.sectionHead}>
          <h2>What I take on</h2>
          <p>I work across ChronoTrack and MYLAPS systems and publish results to RunSignup and Race Roster.</p>
        </div>
        <dl className={styles.services}>
          {SERVICES.map((s) => (
            <div key={s.title}>
              <dt>{s.title}</dt>
              <dd>{s.body}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section>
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
          Looking to tighten up how your own team times? That&apos;s{" "}
          <Link href="/consulting">operations consulting</Link>.
        </p>
      </Section>

      <Section alt>
        <Faq items={FAQ} />
      </Section>

      <CtaBand title="Need a timer?" body="Send the date and what you need covered and I'll reply within a day." need="timing-support" />
    </>
  );
}
