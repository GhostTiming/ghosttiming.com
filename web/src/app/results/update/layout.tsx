import { BotIdClient } from "botid/client";
import type { ReactNode } from "react";
import { PROTECTED_FORMS } from "@/lib/results-updates/protected-forms";

/**
 * The results update pages load the invisible "are you human" check (Vercel
 * BotID) for their two public forms. It is mounted here, not in the site's
 * root layout, so no other page (the crew pages, the live view) loads it.
 */
export default function ResultsUpdateLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <BotIdClient protect={PROTECTED_FORMS} />
      {children}
    </>
  );
}
