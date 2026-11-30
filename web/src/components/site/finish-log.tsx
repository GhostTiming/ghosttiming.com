"use client";

import { useState } from "react";
import type { MonthEntry } from "@/lib/site-stats";
import styles from "@/app/home.module.css";

const MONTH = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });

function monthLabel(month: string) {
  const [y, m] = month.split("-").map(Number);
  return MONTH.format(new Date(Date.UTC(y, m - 1, 1)));
}

const PAGE = 18;

/** The running log: month by month, newest first, race types only. */
export function FinishLog({ months }: { months: MonthEntry[] }) {
  const [count, setCount] = useState(PAGE);
  const visible = months.slice(0, count);
  const remaining = months.length - visible.length;

  let lastYear = "";
  return (
    <div className={styles.log}>
      <ol className={styles.logList}>
        {visible.map((entry) => {
          const year = entry.month.slice(0, 4);
          const showYear = year !== lastYear;
          lastYear = year;
          return (
            <li key={entry.month} className={styles.logRow}>
              <span className={styles.logYear}>{showYear ? year : ""}</span>
              <span className={styles.logMonth}>{monthLabel(entry.month)}</span>
              <span className={styles.logTypes}>
                {entry.types.map((t) => (
                  <span key={t.type} className={styles.logType}>
                    {t.type}
                    {t.count > 1 ? <span className={styles.logTimes}>×{t.count}</span> : null}
                  </span>
                ))}
              </span>
              <span className={styles.logTotal}>
                {entry.total} {entry.total === 1 ? "race" : "races"}
              </span>
            </li>
          );
        })}
      </ol>
      {remaining > 0 ? (
        <button type="button" className={styles.logMore} onClick={() => setCount((c) => c + PAGE * 2)}>
          Show earlier months ({remaining} more)
        </button>
      ) : null}
    </div>
  );
}
