import { ContactForm } from "@/components/site/contact-form";
import { PageHero, Section } from "@/components/site/shell";
import { CONTACT_EMAIL, pageMeta } from "@/lib/site";
import styles from "../../home.module.css";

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
            Send over your date and what you&apos;re looking for, and I&apos;ll follow up within a day. You can also
            reach me at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </>
        }
      />
      <Section alt>
        <div className={styles.contactGrid}>
          <div className={styles.sectionHead}>
            <h2>What helps me quote quickly</h2>
            <p>Race date and location, your distances, how many people you expect and where registration lives.</p>
            <p>
              Putting on a race? I time for race directors together with{" "}
              <a href="/event-organizers.html">Run 4 a Cause</a>, who bring the equipment and event support.
            </p>
          </div>
          <ContactForm initialNeed={searchParams.need} />
        </div>
      </Section>
    </>
  );
}
