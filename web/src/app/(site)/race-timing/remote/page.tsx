import Link from "next/link";
import { CtaBand, Faq, JsonLd, PageHero, Prose, Section } from "@/components/site/shell";
import { pageMeta, serviceSchema, type FaqItem } from "@/lib/site";

const TITLE = "Remote race timing";
const DESCRIPTION =
  "Remote race timing for races anywhere in the country. Use your own timing equipment or have it mailed to you, and an experienced timer scores your race live.";

export const metadata = pageMeta({ title: `${TITLE} | Ghost Timing`, description: DESCRIPTION, path: "/race-timing/remote" });

const FAQ: FaqItem[] = [
  {
    q: "What is remote race timing?",
    a: "Remote race timing splits the job in two. Someone on-site sets up the timing equipment, and the timer connects to it over the internet to monitor reads, score the race and publish results live.",
  },
  {
    q: "What do we need on-site?",
    a: "One person who can set up the timing equipment and stay near it, an internet connection for the equipment, and a phone so we can talk during the race.",
  },
  {
    q: "What if we don't have timing equipment?",
    a: "The equipment is mailed to you before the race with setup instructions, and you mail it back afterward. Timing companies and crews that already own equipment use their own.",
  },
  {
    q: "What happens if the internet drops?",
    a: "The timing equipment keeps recording on its own, so no reads are lost. Results catch up as soon as the connection is back.",
  },
  {
    q: "Is remote timing only for small races?",
    a: "No. It works for any race where the on-site setup is straightforward. I also use it to score several races on the same morning.",
  },
];

export default function RemotePage() {
  return (
    <>
      <JsonLd data={serviceSchema({ name: "Remote race timing", description: DESCRIPTION, path: "/race-timing/remote" })} />
      <PageHero
        crumbs={[
          { name: "Race timing", path: "/race-timing" },
          { name: "Remote", path: "/race-timing/remote" },
        ]}
        title={TITLE}
        answer={
          <>
            With remote timing, someone at your race sets up the equipment and I do the rest from here: monitoring
            reads, scoring, live results and awards. It works whether you own timing equipment or need it mailed to
            you, and it takes travel out of your budget.
          </>
        }
      />

      <Section alt>
        <Prose>
          <h2>Two ways to do it</h2>
          <ul>
            <li>
              <strong>You have timing equipment.</strong> Timing companies and crews with their own equipment set up
              as usual, and I connect to it and run the scoring.
            </li>
            <li>
              <strong>You don&apos;t have timing equipment.</strong> The equipment is mailed to your race ahead of
              time. Your crew sets it up with my help, I time the race from here and you mail it back.
            </li>
          </ul>

          <h2>How it works</h2>
          <ol>
            <li>
              <strong>Ahead of the race.</strong> I build and check the scoring setup, review registrations and walk
              your on-site person through the equipment. If it&apos;s being mailed, it arrives with time to spare.
            </li>
            <li>
              <strong>Race morning.</strong> Your on-site person sets up at the start and finish. I confirm the
              equipment is reading before the first runner starts.
            </li>
            <li>
              <strong>During the race.</strong> I watch reads as they come in, post live results and stay on the phone
              with your crew.
            </li>
            <li>
              <strong>Awards and after.</strong> Award lists go to your announcer, then final results and corrections
              are handled the same as any race I time on-site.
            </li>
          </ol>
        </Prose>
      </Section>

      <Section>
        <Prose>
          <h2>When remote makes sense</h2>
          <ul>
            <li>Your race is outside Florida, or far enough from Orlando that travel would cost more than the timing.</li>
            <li>You have a few reliable people on-site who can follow setup instructions.</li>
            <li>You&apos;re a timing company with more races than timers on a given morning.</li>
          </ul>
          <p>
            Not sure it fits? Tell me about your race and who you&apos;ll have on-site and I&apos;ll tell you plainly
            whether remote will work. Race directors can see everything that comes with{" "}
            <Link href="/race-timing">race timing</Link>, and timing companies can read more about{" "}
            <Link href="/for-timing-companies">timing support</Link>.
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
