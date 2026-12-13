import { CtaBand, Faq, JsonLd, PageHero, Section } from "@/components/site/shell";
import { pageMeta, serviceSchema, type FaqItem } from "@/lib/site";
import styles from "../../home.module.css";

const TITLE = "Race and market studies";
const DESCRIPTION =
  "Race market research for race directors, new-event planners and sponsors: registration health, where your runners come from, competing races and race deserts.";

export const metadata = pageMeta({ title: `${TITLE} | Ghost Timing`, description: DESCRIPTION, path: "/race-studies" });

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

const FAQ: FaqItem[] = [
  {
    q: "What is a race study?",
    a: "A race study is a report on how your race is performing and what its market looks like, built from your registration data and years of public race results.",
  },
  {
    q: "What data do you use?",
    a: "Your live registration data, your past results and public results from other races in your area. Every report lists its sources and none include runner names or personal information.",
  },
  {
    q: "Do I need to be a timing client?",
    a: "No. Studies stand on their own.",
  },
];

export default function RaceStudiesPage() {
  return (
    <>
      <JsonLd data={serviceSchema({ name: "Race and market studies", description: DESCRIPTION, path: "/race-studies" })} />
      <PageHero
        crumbs={[{ name: "Race studies", path: "/race-studies" }]}
        title={TITLE}
        answer={
          <>
            A race study shows how your race is really tracking and where the opportunity is. I combine live
            registration data with years of race results to give race directors, new-event planners and sponsors a
            clear picture of their market.
          </>
        }
      />

      <Section alt>
        <div className={styles.sectionHead}>
          <h2>What a study can cover</h2>
          <p>Each finding comes with what it means, why it matters and a recommended next step.</p>
        </div>
        <dl className={styles.services}>
          {STUDY.map((s) => (
            <div key={s.title}>
              <dt>{s.title}</dt>
              <dd>{s.body}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section>
        <Faq items={FAQ} />
      </Section>

      <CtaBand title="Ask about a race study" body="Tell me about your race or the event you're planning and I'll reply within a day." need="race-study" />
    </>
  );
}
