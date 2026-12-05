import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveBoard } from "@/components/crew/LiveBoard";
import { CREW_CODE_PATTERN } from "@/lib/crew-code";

export const metadata: Metadata = {
  title: "Crew live · Ghost Timing",
  description: "Live timing box status for race crew.",
  robots: { index: false, follow: false },
};

/**
 * The page a crew link opens: ghosttiming.com/live/<code>. No sign-in; the
 * code in the link is the key, and Ghost Streamer shows the link to copy.
 */
export default function CrewLiveLinkPage({ params }: { params: { code: string } }) {
  const code = String(params.code ?? "").trim().toLowerCase();
  if (!CREW_CODE_PATTERN.test(code)) notFound();
  return <LiveBoard code={code} />;
}
