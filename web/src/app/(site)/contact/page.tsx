import { ContactForm } from "@/components/site/contact-form";
import { PageHero, Section } from "@/components/site/shell";
import { CONTACT_EMAIL, pageMeta } from "@/lib/site";
import styles from "../../home.module.css";
import site from "../../site.module.css";

export const metadata = pageMeta({
  title: "Contact | Ghost Timing",
  description:
    "Tell me about your race, your timing company or the study you have in mind. I reply within a day.",
  path: "/contact",
});

export default function ContactPage({ searchParams }: { searchParams: { need?: string } }) {
  return (
    <>
      <PageHero
        crumbs={[{ name: "Contact", path: "/contact" }]}
        title="Tell me about your race"
        answer={
          <>
            Pick what you need, add a few details and I&apos;ll follow up within a day. You can also reach me at{" "}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </>
        }
      />
      <Section alt>
        <div className={site.contactLayout}>
          <div className={styles.sectionHead}>
            <h2>What happens next</h2>
            <p>I read every inquiry myself and reply within a day, usually sooner.</p>
            <p>
              For race timing, I&apos;ll come back with a quote or a couple of quick questions. Don&apos;t have every
              detail yet? Send what you have.
            </p>
            <p>
              Putting on a race? You get all of us at Run 4 a Cause. Together we bring the equipment, the event
              support and the timing.
            </p>
          </div>
          <ContactForm initialNeed={searchParams.need} />
        </div>
      </Section>
    </>
  );
}
