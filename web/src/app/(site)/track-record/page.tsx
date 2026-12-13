import { getSiteStats } from "@/lib/site-stats";
import { RaceMap } from "@/components/site/race-map";
import { FinishLog } from "@/components/site/finish-log";
import { CtaBand, PageHero, Prose, Section } from "@/components/site/shell";
import { pageMeta } from "@/lib/site";
import styles from "../../home.module.css";

export const revalidate = 3600;

const TITLE = "Track record";

export const metadata = pageMeta({
  title: "Track record: 1,400+ races timed since 2011 | Ghost Timing",
  description:
    "Every race I've timed and supported since 2011: a map of where, a breakdown by race type and a month-by-month log. More than 1,400 races in 18 states.",
  path: "/track-record",
});

export default async function TrackRecordPage() {
  const stats = await getSiteStats();
  const maxType = stats ? Math.max(...stats.types.map((t) => t.count)) : 1;
  const currentYear = new Date().getFullYear();
  const thisYear = stats?.years.find((y) => y.year === currentYear)?.count ?? 0;

  return (
    <>
      <PageHero
        crumbs={[{ name: "Track record", path: "/track-record" }]}
        title={TITLE}
        answer={
          stats ? (
            <>
              I&apos;ve timed and supported {stats.events.toLocaleString("en-US")} races since 2011, in {stats.cities}{" "}
              cities across {stats.states} states. {thisYear > 0 ? `${thisYear} of those were in ${currentYear}.` : null}
            </>
          ) : (
            <>I&apos;ve timed and supported more than 1,400 races since 2011, in 18 states.</>
          )
        }
      />

      {stats ? (
        <>
          <Section alt>
            <div className={styles.sectionHead}>
              <h2>Where I&apos;ve worked</h2>
            </div>
            <RaceMap points={stats.points} />
          </Section>

          <Section>
            <div className={styles.chartGrid}>
              <div>
                <h2 className={styles.chartTitle}>Kinds of races*</h2>
                <ul className={styles.bars}>
                  {stats.types.map((t) => (
                    <li key={t.type}>
                      <span className={styles.barLabel}>{t.type}</span>
                      <span className={styles.barTrack}>
                        <span className={styles.barFill} style={{ width: `${(t.count / maxType) * 100}%` }} />
                      </span>
                      <span className={styles.barValue}>{t.count}</span>
                    </li>
                  ))}
                </ul>
                <p className={styles.chartNote}>
                  *Events with more than one distance count toward each one, so a 5K &amp; 10K adds to both.
                </p>
              </div>
            </div>
          </Section>

          <Section alt>
            <div className={styles.logHead}>
              <h2 className={styles.chartTitle}>The running log</h2>
            </div>
            <FinishLog months={stats.months} />
          </Section>
        </>
      ) : (
        <Section alt>
          <Prose>
            <p>The live map and race log are loading from my booking records. Check back shortly.</p>
          </Prose>
        </Section>
      )}

      <CtaBand />
    </>
  );
}
