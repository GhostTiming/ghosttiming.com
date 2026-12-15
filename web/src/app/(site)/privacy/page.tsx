import Link from "next/link";
import { PageHero, Prose, Section } from "@/components/site/shell";
import { CONTACT_EMAIL, pageMeta } from "@/lib/site";

export const metadata = pageMeta({
  title: "Privacy | Ghost Timing",
  description: "What ghosttiming.com keeps when you visit or send an inquiry, and what it never does.",
  path: "/privacy",
});

export default function PrivacyPage() {
  return (
    <>
      <PageHero
        crumbs={[{ name: "Privacy", path: "/privacy" }]}
        title="Privacy"
        answer={
          <>
            This site keeps two things: what you send me through the contact form, and anonymous stats on how the site
            is used. Nothing is sold or shared for advertising.
          </>
        }
        byline="Updated December 15, 2026."
      />
      <Section alt>
        <Prose>
          <h2>When you send an inquiry</h2>
          <p>
            The contact form saves what you enter (your name, email, phone if you add it and the details about your
            race) so I can reply and keep track of the conversation. It&apos;s stored in my own customer records and
            sent to my business email as an alert. If you&apos;d like it deleted, email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </p>

          <h2>Visit stats</h2>
          <p>To see which pages are useful, the site keeps anonymous stats on each visit:</p>
          <ul>
            <li>the pages viewed, how long each was on screen and how far down it was read</li>
            <li>the buttons and links clicked, by their wording (never anything typed into a field)</li>
            <li>where the visit came from, such as a search engine or another site</li>
            <li>the kind of device and browser</li>
            <li>
              an approximate location (city, state and country) worked out from your network address. The address
              itself is not stored.
            </li>
          </ul>
          <p>
            Each visit gets a random number that ends when you close the tab. The site also counts on your own device
            whether you&apos;ve been here before, and only that count is sent. There are no advertising or tracking
            cookies, and no profile of you is built across visits.
          </p>
          <p>
            To stop the stats on your browser, open <Link href="/?stats=off">ghosttiming.com/?stats=off</Link>. To turn
            them back on, use <Link href="/?stats=on">?stats=on</Link>.
          </p>

          <h2>Who handles the data</h2>
          <p>
            The site runs on Vercel, the data is stored with Neon and email goes through Google Workspace. They hold it
            on my behalf and don&apos;t use it for anything else.
          </p>

          <h2>Questions</h2>
          <p>
            Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> with any question about your information.
          </p>
        </Prose>
      </Section>
    </>
  );
}
