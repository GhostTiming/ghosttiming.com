import type { Metadata } from "next";
import { RunnerUpdateForm } from "@/components/results-updates/RunnerUpdateForm";

export const metadata: Metadata = { title: "Questions about your results · Run 4 a Cause", robots: { index: false } };

export default function RunnerUpdatePage({ params }: { params: { code: string } }) {
  return <RunnerUpdateForm code={params.code} />;
}
