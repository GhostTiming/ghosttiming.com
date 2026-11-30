"use client";

import { useEffect, useState } from "react";
import styles from "@/app/home.module.css";

/** The finish-clock readout: counts up to the live total once, on load. */
export function RaceClock({ value }: { value: number }) {
  const [shown, setShown] = useState(value);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const duration = 1600;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    setShown(0);
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  const digits = shown.toLocaleString("en-US");
  return (
    <span className={styles.clockDigits} aria-label={value.toLocaleString("en-US")}>
      <span aria-hidden>{digits}</span>
    </span>
  );
}
