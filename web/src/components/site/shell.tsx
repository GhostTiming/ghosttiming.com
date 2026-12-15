import Image from "next/image";
import Link from "next/link";
import { Big_Shoulders_Display, Montserrat } from "next/font/google";
import styles from "@/app/home.module.css";
import site from "@/app/site.module.css";
import { CONTACT_EMAIL, crumbSchema, faqSchema, type Crumb, type FaqItem } from "@/lib/site";
import { SiteTracker } from "@/components/site/site-tracker";

const display = Big_Shoulders_Display({ subsets: ["latin"], weight: ["600", "800"], variable: "--font-display" });
const body = Montserrat({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-body" });

const NAV = [
  { href: "/race-timing", label: "Race timing" },
  { href: "/for-timing-companies", label: "Timing companies" },
  { href: "/consulting", label: "Consulting" },
  { href: "/race-studies", label: "Race studies" },
  { href: "/track-record", label: "Track record" },
  { href: "/guides", label: "Guides" },
];

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function SiteShell({ children }: { children: React.ReactNode }) {
  const year = new Date().getFullYear();
  return (
    <div className={`${styles.page} ${display.variable} ${body.variable}`}>
      <a href="#main" className={styles.skip}>
        Skip to content
      </a>
      <header className={styles.header}>
        <div className={styles.wrap}>
          <Link href="/" className={styles.brand}>
            <Image src="/assets/icon_file.png" alt="" width={34} height={34} unoptimized className={styles.brandMark} />
            <span>Ghost Timing</span>
          </Link>
          <nav className={styles.nav} aria-label="Main">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>
          <Link href="/contact" className={`${styles.buttonSmall} ${site.hideSmall}`}>
            Tell me about your race
          </Link>
          <details className={site.menu}>
            <summary>Menu</summary>
            <nav aria-label="Menu">
              {NAV.map((item) => (
                <Link key={item.href} href={item.href}>
                  {item.label}
                </Link>
              ))}
              <Link href="/contact">Contact</Link>
            </nav>
          </details>
        </div>
      </header>

      <SiteTracker />
      <main id="main">{children}</main>

      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <div className={site.footerGrid}>
            <div>
              <p>© {year} Ghost Timing &amp; Race Support</p>
              <p>Race timing, scoring and results. Based in Orlando, Florida and working nationwide.</p>
              <p>
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
              </p>
            </div>
            <div>
              <h2>Race directors</h2>
              <ul>
                <li><Link href="/race-timing">Race timing</Link></li>
                <li><Link href="/race-timing/florida">Florida race timing</Link></li>
                <li><Link href="/race-timing/remote">Remote race timing</Link></li>
                <li><Link href="/race-timing/cost">How timing is priced</Link></li>
              </ul>
            </div>
            <div>
              <h2>Timers</h2>
              <ul>
                <li><Link href="/for-timing-companies">Timing support</Link></li>
                <li><Link href="/consulting">Operations consulting</Link></li>
                <li><Link href="/race-studies">Race studies</Link></li>
              </ul>
            </div>
            <div>
              <h2>More</h2>
              <ul>
                <li><Link href="/track-record">Track record</Link></li>
                <li><Link href="/guides">Guides</Link></li>
                <li><Link href="/contact">Contact</Link></li>
                <li><Link href="/privacy">Privacy</Link></li>
                <li><a href="https://getrunvibes.com">Run Vibes</a></li>
              </ul>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function PageHero({
  crumbs,
  title,
  answer,
  byline,
  children,
}: {
  crumbs: Crumb[];
  title: string;
  answer: React.ReactNode;
  byline?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={site.pageHero}>
      <div className={styles.wrap}>
        <JsonLd data={crumbSchema(crumbs)} />
        <nav aria-label="Breadcrumb">
          <ol className={site.crumbs}>
            <li>
              <Link href="/">Home</Link>
            </li>
            {crumbs.map((c, i) => (
              <li key={c.path}>{i === crumbs.length - 1 ? <span aria-current="page">{c.name}</span> : <Link href={c.path}>{c.name}</Link>}</li>
            ))}
          </ol>
        </nav>
        <h1 className={site.pageTitle}>{title}</h1>
        <p className={site.answer}>{answer}</p>
        {byline ? <p className={site.byline}>{byline}</p> : null}
        {children}
      </div>
    </section>
  );
}

export function Section({ alt, children }: { alt?: boolean; children: React.ReactNode }) {
  return (
    <section className={`${styles.section} ${alt ? `${styles.sectionAlt} ${site.sectionAltCards}` : ""}`}>
      <div className={styles.wrap}>{children}</div>
    </section>
  );
}

export function Prose({ children }: { children: React.ReactNode }) {
  return <div className={site.prose}>{children}</div>;
}

export function Faq({ items, heading = "Common questions" }: { items: FaqItem[]; heading?: string }) {
  return (
    <>
      <JsonLd data={faqSchema(items)} />
      <div className={site.prose}>
        <h2>{heading}</h2>
      </div>
      <div className={site.faq}>
        {items.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </>
  );
}

export type CardItem = { href: string; title: string; body: string; more: string };

export function Cards({ items }: { items: CardItem[] }) {
  return (
    <ul className={site.cards}>
      {items.map((item) => (
        <li key={item.href}>
          <Link href={item.href} className={site.card}>
            <h3>{item.title}</h3>
            <p>{item.body}</p>
            <span className={site.cardMore}>{item.more}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function CtaBand({
  title = "Tell me about your race",
  body = "Send your date, location and distances and I'll reply within a day.",
  label = "Get in touch",
  need,
}: {
  title?: string;
  body?: string;
  label?: string;
  need?: string;
}) {
  return (
    <Section>
      <div className={site.ctaBand}>
        <div>
          <h2>{title}</h2>
          <p>{body}</p>
        </div>
        <Link href={need ? `/contact?need=${need}` : "/contact"} className={styles.buttonPrimary}>
          {label}
        </Link>
      </div>
    </Section>
  );
}
