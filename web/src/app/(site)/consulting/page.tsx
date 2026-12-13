import Link from "next/link";
import { CtaBand, Faq, JsonLd, PageHero, Prose, Section } from "@/components/site/shell";
import { pageMeta, serviceSchema, type FaqItem } from "@/lib/site";
import styles from "../../home.module.css";

const TITLE = "Timing operations consulting";
const DESCRIPTION =
  "Consulting for race timers and timing companies: race-day workflows, equipment setup, crew training and custom software, from a timer with 1,400+ races.";

export const metadata = pageMeta({ title: `${TITLE} | Ghost Timing`, description: DESCRIPTION, path: "/consulting" });

const AREAS = [
  {
    title: "Race-day workflows",
    body: "Checklists and handoffs for the week before, the morning of and the hour after, so the same steps happen at every race no matter who's on the crew.",
  },
  {
    title: "Pre-race checks",
    body: "A repeatable way to verify scoring builds against the race website and catch registration problems before they turn into results problems.",
  },
  {
    title: "Equipment management",
    body: "How to set up, assign, track and troubleshoot your timing equipment across several races on the same morning.",
  },
  {
    title: "Multi-race mornings",
    body: "Scoring more than one race at a time without adding a timer for each: station setup, crew roles and what to watch.",
  },
  {
    title: "Custom software",
    body: "I build my own race-day tools, including live read monitoring, registration audits and results checks. I can help you scope yours or build it with you.",
  },
  {
    title: "Crew training",
    body: "Getting new crew leads comfortable with setup, read monitoring and the problems that only show up at 6 a.m.",
  },
];

const FAQ: FaqItem[] = [
  {
    q: "Who is timing consulting for?",
    a: "Timing companies that are growing past what one person can keep in their head, race organizations that time their own events, and timers who want a second set of eyes on how they work.",
  },
  {
    q: "How does an engagement start?",
    a: "With a conversation about where race day feels hardest. From there I'll suggest a scope, which can be as small as reviewing one workflow or as large as riding along for a race weekend.",
  },
  {
    q: "Do you work with systems other than ChronoTrack and MYLAPS?",
    a: "Those are the systems I time on. Workflows, checks and crew training carry over to any system; hardware troubleshooting is specific to those two.",
  },
];

export default function ConsultingPage() {
  return (
    <>
      <JsonLd data={serviceSchema({ name: "Timing operations consulting", description: DESCRIPTION, path: "/consulting" })} />
      <PageHero
        crumbs={[{ name: "Consulting", path: "/consulting" }]}
        title={TITLE}
        answer={
          <>
            I help race timers and timing companies run smoother race days: workflows, equipment setup, crew training
            and custom software. All of it comes from what has actually held up across more than a thousand races.
          </>
        }
      />

      <Section alt>
        <div className={styles.sectionHead}>
          <h2>Where I can help</h2>
        </div>
        <dl className={styles.services}>
          {AREAS.map((s) => (
            <div key={s.title}>
              <dt>{s.title}</dt>
              <dd>{s.body}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section>
        <Prose>
          <h2>Why I do this</h2>
          <p>
            Most timing mistakes aren&apos;t equipment failures. They&apos;re a wrong age group, a start time that
            changed on the website and not in the build, or a box nobody checked. Those are process problems, and
            process is fixable.
          </p>
          <p>
            Need hands and not advice? See <Link href="/for-timing-companies">timing support</Link>.
          </p>
        </Prose>
      </Section>

      <Section alt>
        <Faq items={FAQ} />
      </Section>

      <CtaBand title="Let's talk through your race day" body="Tell me where it feels hardest and I'll reply within a day." need="consulting" />
    </>
  );
}
