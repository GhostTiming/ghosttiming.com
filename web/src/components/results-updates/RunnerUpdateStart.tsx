"use client";

import { useEffect, useState } from "react";
import { detectRace } from "@/lib/results-updates/referrer";
import { BrandShell } from "./BrandShell";
import { ManualRequestForm } from "./ManualRequestForm";
import { RunnerUpdateForm } from "./RunnerUpdateForm";

/**
 * One link for every race. The race comes from the link itself (results pages
 * put it there) or from the results page the runner came from. When neither
 * says which race it is, the runner writes to the timing team directly: the
 * races being timed are never listed here, because that list is not public.
 */
export function RunnerUpdateStart({ codes, detected }: { codes: string[]; detected: string | null }) {
  const [code, setCode] = useState<string | null>(detected);

  // The server sees where the runner came from on most browsers; this covers the rest.
  useEffect(() => {
    if (code) return;
    const found = detectRace(codes, document.referrer);
    if (found) setCode(found);
  }, [code, codes]);

  if (code) return <RunnerUpdateForm code={code} />;

  return (
    <BrandShell title="Questions about your results?" subtitle="Tell us your race and what needs fixing.">
      <ManualRequestForm reason="The link did not say which race it was for, so the runner wrote in directly." />
    </BrandShell>
  );
}
