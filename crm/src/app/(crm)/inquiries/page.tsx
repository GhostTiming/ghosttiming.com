import { redirect } from "next/navigation";

/** Inquiries moved under Website (Dec 15, 2026). Old links and email alerts still land here. */
export default async function OldInquiriesPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  redirect(show ? `/website/inquiries?show=${encodeURIComponent(show)}` : "/website/inquiries");
}
