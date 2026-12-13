import { notFound } from "next/navigation";
import { CtaBand, Faq, JsonLd, PageHero, Prose, Section } from "@/components/site/shell";
import { GUIDES, getGuide } from "@/lib/guides";
import { articleSchema, pageMeta } from "@/lib/site";

export const dynamicParams = false;

export function generateStaticParams() {
  return GUIDES.map((g) => ({ slug: g.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }) {
  const guide = getGuide(params.slug);
  if (!guide) return {};
  return pageMeta({ title: `${guide.title} | Ghost Timing`, description: guide.description, path: `/guides/${guide.slug}` });
}

const UPDATED = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export default function GuidePage({ params }: { params: { slug: string } }) {
  const guide = getGuide(params.slug);
  if (!guide) notFound();
  const path = `/guides/${guide.slug}`;

  return (
    <>
      <JsonLd data={articleSchema({ title: guide.title, description: guide.description, path, updated: guide.updated })} />
      <PageHero
        crumbs={[
          { name: "Guides", path: "/guides" },
          { name: guide.title, path },
        ]}
        title={guide.title}
        answer={guide.answer}
        byline={`By Michelle, race timer since 2011. Updated ${UPDATED.format(new Date(`${guide.updated}T00:00:00Z`))}.`}
      />
      <Section alt>
        <Prose>{guide.body}</Prose>
      </Section>
      <Section>
        <Faq items={guide.faq} />
      </Section>
      <CtaBand />
    </>
  );
}
