import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CrewUpdateForm } from "@/components/results-updates/CrewUpdateForm";
import { requireCrewCookie } from "@/lib/crew-auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Participant update · Run 4 a Cause crew", robots: { index: false } };

export default async function CrewUpdatesPage() {
  if (!(await requireCrewCookie())) redirect("/crew/live/login?next=/crew/updates");
  return <CrewUpdateForm />;
}
