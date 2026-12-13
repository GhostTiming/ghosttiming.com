import { Cards, CtaBand, PageHero, Section } from "@/components/site/shell";
import { GUIDES } from "@/lib/guides";
import { pageMeta } from "@/lib/site";

export const metadata = pageMeta({
  title: "Race timing guides for race directors | Ghost Timing",
  description:
    "Plain answers to the questions race directors ask most about timing, results and awards, from a race timer with more than 1,400 races.",
  path: "/guides",
});

export default function GuidesPage() {
  return (
    <>
      <PageHero
        crumbs={[{ name: "Guides", path: "/guides" }]}
        title="Guides for race directors"
        answer={<>The questions I get asked most about timing, results and awards, answered the way I&apos;d answer them at your start line.</>}
      />
      <Section alt>
        <Cards items={GUIDES.map((g) => ({ href: `/guides/${g.slug}`, title: g.title, body: g.summary, more: "Read the guide" }))} />
      </Section>
      <CtaBand />
    </>
  );
}
