import type { Metadata } from "next";
import { ConfirmView } from "@/components/results-updates/ConfirmView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Confirm your update · Run 4 a Cause", robots: { index: false } };

export default function ConfirmPage({ searchParams }: { searchParams: { token?: string } }) {
  return <ConfirmView token={typeof searchParams.token === "string" ? searchParams.token : ""} />;
}
