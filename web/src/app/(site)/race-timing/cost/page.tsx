import Link from "next/link";
import { CtaBand, Faq, JsonLd, PageHero, Prose, Section } from "@/components/site/shell";
import { pageMeta, serviceSchema, type FaqItem } from "@/lib/site";

const TITLE = "How much does race timing cost?";
const DESCRIPTION =
  "What goes into a race timing quote: field size, distances, timing points, on-site or remote and your date. Plus the questions to ask any timer before you sign.";

export const metadata = pageMeta({ title: `${TITLE} | Ghost Timing`, description: DESCRIPTION, path: "/race-timing/cost" });

const FAQ: FaqItem[] = [
  {
    q: "How is race timing usually priced?",
    a: "Most timers charge either a base fee plus a per-runner fee, or a flat fee by field size. Extra timing points, extra distances and travel are usually added on top.",
  },
  {
    q: "Is chip timing worth it for a small race?",
    a: "Usually, yes. Runners expect accurate results and quick awards even at a small 5K, and timing is one of the few things they'll remember if it goes wrong.",
  },
  {
    q: "How do I get a quote?",
    a: "Send me your date, location, distances, expected field size and how registration is set up. I'll reply within a day.",
  },
];

export default function CostPage() {
  return (
    <>
      <JsonLd data={serviceSchema({ name: "Race timing quotes", description: DESCRIPTION, path: "/race-timing/cost" })} />
      <PageHero
        crumbs={[
          { name: "Race timing", path: "/race-timing" },
          { name: "Cost", path: "/race-timing/cost" },
        ]}
        title={TITLE}
        answer={
          <>
            Race timing is quoted per race. The price depends on how many people you expect, how many distances and
            timing points you have, whether timing is on-site or remote, and your date. Every race I time gets its own
            quote.
          </>
        }
      />

      <Section alt>
        <Prose>
          <h2>What goes into a quote</h2>
          <ul>
            <li>
              <strong>Field size.</strong> More runners means more bibs, more reads and more results to verify.
            </li>
            <li>
              <strong>Distances.</strong> A 5K on its own is simpler to score than a 5K, 10K and half marathon sharing
              a finish line.
            </li>
            <li>
              <strong>Timing points.</strong> A shared start and finish is one setup. A separate start, a separate
              finish or timed points on course each add equipment and crew.
            </li>
            <li>
              <strong>On-site or remote.</strong> <Link href="/race-timing/remote">Remote timing</Link> takes travel
              out of the price.
            </li>
            <li>
              <strong>Your date.</strong> Thanksgiving and the busiest race-season weekends book first.
            </li>
          </ul>
        </Prose>
      </Section>

      <Section>
        <Prose>
          <h2>Questions to ask any timer</h2>
          <p>Quotes are hard to compare unless you know what each one covers. Before you sign with anyone, ask:</p>
          <ul>
            <li>Is setting up divisions, age groups and awards included, and who checks it against our website?</li>
            <li>Will results post live, and where?</li>
            <li>What&apos;s the backup if a chip doesn&apos;t read?</li>
            <li>Who handles result corrections after the race, and for how long?</li>
            <li>How many hours on-site are included, and what happens if the race runs long?</li>
            <li>Who will actually be at my race, and how many have they timed?</li>
          </ul>
          <p>
            Here&apos;s <Link href="/race-timing">what&apos;s included</Link> when I time your race.
          </p>
        </Prose>
      </Section>

      <Section alt>
        <Faq items={FAQ} />
      </Section>

      <CtaBand title="Get a quote for your race" need="race-timing" />
    </>
  );
}
