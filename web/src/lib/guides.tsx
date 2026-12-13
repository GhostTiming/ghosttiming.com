import Link from "next/link";
import type { FaqItem } from "@/lib/site";

export type Guide = {
  slug: string;
  title: string;
  description: string;
  summary: string;
  answer: string;
  updated: string;
  body: React.ReactNode;
  faq: FaqItem[];
};

export const GUIDES: Guide[] = [
  {
    slug: "gun-time-vs-chip-time",
    title: "Gun time vs chip time: which should your race use?",
    description:
      "Gun time starts when the race starts. Chip time starts when each runner crosses the start line. Here's which one to use for overall and age group awards.",
    summary: "What each one measures and which to use for overall and age group awards.",
    answer:
      "Gun time runs from the official start of the race to the moment a runner finishes. Chip time runs from the moment that runner crosses the start line to the moment they finish. I recommend gun time for overall awards and chip time for age group awards.",
    updated: "2026-12-13",
    body: (
      <>
        <h2>The difference in one example</h2>
        <p>
          Your 5K starts at 7:30:00. A runner near the back of the pack takes 40 seconds to reach the start line and
          finishes at 7:58:10. Her <strong>gun time</strong> is 28:10. Her <strong>chip time</strong> is 27:30.
        </p>
        <p>
          In a race of 150 people the two numbers are a few seconds apart. In a race of 3,000 they can be minutes
          apart, which is why the choice matters more as your race grows.
        </p>

        <h2>Why overall awards should use gun time</h2>
        <p>
          Overall awards are a race to the line. If you score them by chip time, someone who started 30 seconds back
          can &quot;beat&quot; the runner everyone watched break the tape, and nobody finds out until results post.
          Gun time keeps the award order the same as the finish order your crowd, your announcer and your backup
          timing all saw.
        </p>
        <p>
          Runners who are racing for the win know to line up at the front. Say so on your website and at the start.
        </p>

        <h2>Why age group awards can use chip time</h2>
        <p>
          Age group runners are spread through the whole field and aren&apos;t racing each other head to head. Chip
          time rewards the run each person actually had, wherever they started. It&apos;s also the number most runners
          care about and the one they&apos;ll compare to their last race.
        </p>

        <h2>What to put on your race website</h2>
        <ul>
          <li>Which time decides overall awards and which decides age group awards.</li>
          <li>Whether your race has a timed start line. Without one, every result is gun time.</li>
          <li>A note that runners competing for overall awards should start at the front.</li>
        </ul>
        <p>
          Whatever you choose, tell your timer before the scoring is built. It&apos;s one of the first things I ask.
          More on that in <Link href="/guides/what-your-race-timer-needs">what your race timer needs from you</Link>.
        </p>
      </>
    ),
    faq: [
      {
        q: "Is chip time or gun time the official time?",
        a: "It depends on the race. Most races publish both. What matters is which one the race uses for awards, and that should be stated on the race website.",
      },
      {
        q: "Does a race need a timed start line to have chip time?",
        a: "Yes. Chip time needs a read when each runner crosses the start. Without timing at the start, all results are gun time.",
      },
      {
        q: "Can a runner win overall with a slower gun time?",
        a: "Only if the race scores overall awards by chip time, which I don't recommend. With gun time, the first runner across the finish line wins.",
      },
    ],
  },
  {
    slug: "what-your-race-timer-needs",
    title: "What your race timer needs from you",
    description:
      "A race director's checklist of what to send your timer: course layout, start times, awards, age groups, registration access and a race-day contact.",
    summary: "The short list of details that make race day go smoothly.",
    answer:
      "Your race timer needs five things from you: your course layout, your start times, your awards structure, access to your registration data and a race-day contact. Send them as early as you have them, and tell your timer whenever one of them changes.",
    updated: "2026-12-13",
    body: (
      <>
        <h2>The basics</h2>
        <ul>
          <li>
            <strong>Date, location and distances.</strong> Every distance, including the kids&apos; run if it&apos;s
            timed.
          </li>
          <li>
            <strong>Expected field size.</strong> Last year&apos;s number or your best guess.
          </li>
          <li>
            <strong>Course layout.</strong> Is the start in the same place as the finish? Are there any points on
            course you want timed? A course map answers most of this.
          </li>
        </ul>

        <h2>How the race gets scored</h2>
        <ul>
          <li>
            <strong>Start times.</strong> For every distance and every wave.
          </li>
          <li>
            <strong>Awards.</strong> How deep overall awards go, whether there&apos;s a masters category, your age
            groups and whether winners can take more than one award. See{" "}
            <Link href="/guides/race-awards-and-age-groups">setting up awards and age groups</Link>.
          </li>
          <li>
            <strong>Gun time or chip time.</strong> For overall and for age groups. See{" "}
            <Link href="/guides/gun-time-vs-chip-time">gun time vs chip time</Link>.
          </li>
          <li>
            <strong>Registration access.</strong> So your timer can pull participants directly and check them for
            problems.
          </li>
        </ul>

        <h2>Race-day logistics</h2>
        <ul>
          <li>
            <strong>How bibs are being assigned.</strong> Ahead of time or at packet pickup, and by whom.
          </li>
          <li>
            <strong>When registration closes.</strong> And whether you&apos;re taking race-day sign-ups.
          </li>
          <li>
            <strong>A race-day contact.</strong> One person with a phone who can make a call on a disputed result.
          </li>
        </ul>

        <h2>Earlier is always better</h2>
        <p>
          None of this needs to wait for race week. The sooner your timer has the full picture, the more time there is
          to build the scoring, check it against your website and catch problems while they&apos;re still easy to fix.
          If a detail isn&apos;t decided yet, say so and send the rest.
        </p>

        <h2>The one that causes the most trouble</h2>
        <p>
          Changes. A start time moves by fifteen minutes, an age group gets added, a 10K becomes a 5-miler. The website
          gets updated and the timer doesn&apos;t hear about it. I check every race I build against its website for
          exactly this reason, but the fastest fix is a quick message when something changes.
        </p>
      </>
    ),
    faq: [
      {
        q: "How early should I send my timer race details?",
        a: "As early as you have them. Ideally your timer has everything when you book or soon after, with updates as soon as anything changes.",
      },
      {
        q: "Does my timer need access to my registration account?",
        a: "It helps a lot. Direct access lets the timer pull participants as they register and catch duplicate bibs, missing ages and double sign-ups before race day.",
      },
      {
        q: "What if I'm taking registrations on race day?",
        a: "Tell your timer ahead of time and agree on how those runners get into the scoring before the race starts. Late entries are the most common source of missing results.",
      },
    ],
  },
  {
    slug: "race-awards-and-age-groups",
    title: "How to set up race awards and age groups",
    description:
      "A practical way to structure overall, masters and age group awards for a 5K or longer race so they're fair, easy to score and quick to hand out.",
    summary: "How to structure awards so they're fair, easy to score and quick to hand out.",
    answer:
      "A solid starting point for most races is top three overall, a masters award and top three in each age group, with separate female and male awards in every category. Decide up front whether a runner can win more than one award, publish all of it on your race website and consider rolling awards so the ceremony stays short.",
    updated: "2026-12-13",
    body: (
      <>
        <h2>Start with three layers</h2>
        <ul>
          <li>
            <strong>Overall.</strong> The first finishers in the whole race. Top three is standard and top one is fine
            for a small race.
          </li>
          <li>
            <strong>Masters.</strong> The first finishers aged 40 and over. Optional, and popular with the runners who
            qualify.
          </li>
          <li>
            <strong>Age groups.</strong> Everyone else, in age bands.
          </li>
        </ul>

        <h2>Five-year or ten-year age groups?</h2>
        <p>
          Five-year bands (30-34, 35-39) are what runners expect at most road races and they feel fairest. Ten-year
          bands (30-39) mean fewer awards to buy and suit a smaller field. A quick test: count last year&apos;s
          finishers per band. If most five-year bands had fewer than three people, go to ten.
        </p>
        <p>
          Give kids their own bands at the bottom, such as 10 and under and 11-14, and keep going at the top for as
          long as you have runners. Your oldest finishers notice when the last band is 60 and over.
        </p>

        <h2>Decide on double-dipping</h2>
        <p>
          Can the overall winner also take first in her age group? Most races say no: overall winners come out of the
          age group results and the next runner moves up. Either answer works. Not deciding is what causes the
          argument at the awards table.
        </p>

        <h2>Match the awards to the time you score by</h2>
        <p>
          I score overall awards by gun time and age group awards by chip time unless a race tells me otherwise. The
          reasoning is in <Link href="/guides/gun-time-vs-chip-time">gun time vs chip time</Link>.
        </p>

        <h2>Keep it moving with rolling awards</h2>
        <p>
          A long awards ceremony is where a great race morning loses its energy. Reading every age group from the
          stage can take longer than the race did, and most of the crowd is waiting on one name.
        </p>
        <p>
          Rolling awards fix that. Celebrate your top overall winners on stage, where the moment belongs, and send age
          group winners to a separate awards pickup spot. As each age group is settled, winners check their result and
          collect their award whenever they&apos;re ready.
        </p>
        <ul>
          <li>
            <strong>Runners get their awards sooner.</strong> Nobody waits an hour to hear their name, and nobody
            leaves before their category is called.
          </li>
          <li>
            <strong>The stage stays special.</strong> Your overall winners get a real moment in front of a crowd
            that&apos;s still there.
          </li>
          <li>
            <strong>Late finishers don&apos;t hold anything up.</strong> An age group with runners still on course
            simply opens for pickup once it&apos;s decided.
          </li>
        </ul>
        <p>
          To make it work, put the pickup spot somewhere easy to find, give it a volunteer or two with the award lists
          and tell runners about it before the race and at the finish.
        </p>

        <h2>A few things that help either way</h2>
        <ul>
          <li>Publish the full awards structure on your website so nobody is surprised.</li>
          <li>If you hold a ceremony, set a time and stick to it.</li>
          <li>Collect ages or birthdates at registration. A runner with no age can&apos;t be placed in an age group.</li>
        </ul>
      </>
    ),
    faq: [
      {
        q: "How many age group awards should a 5K give?",
        a: "Top three female and male in each age group is the most common setup. Smaller races often award only first place or use ten-year age groups to keep the number manageable.",
      },
      {
        q: "What are rolling awards?",
        a: "Rolling awards means age group winners pick up their awards from a separate awards pickup spot as soon as their category is final, while only the top overall winners are recognized on stage. It keeps the ceremony short and gets runners their awards sooner.",
      },
      {
        q: "What age is masters in a road race?",
        a: "Masters is 40 and over at most road races.",
      },
      {
        q: "Can a runner win both an overall and an age group award?",
        a: "Only if the race allows it. Most races remove overall and masters winners from age group awards so more runners are recognized.",
      },
    ],
  },
];

export function getGuide(slug: string) {
  return GUIDES.find((g) => g.slug === slug);
}
