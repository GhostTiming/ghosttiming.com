import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ReviewQueue } from "@/components/results-updates/ReviewQueue";
import { requireAdminCookie } from "@/lib/results-updates/admin-auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Results updates · Ghost Timing", robots: { index: false } };

export default async function AdminUpdatesPage() {
  if (!(await requireAdminCookie())) redirect("/admin/updates/login");
  return <ReviewQueue />;
}
