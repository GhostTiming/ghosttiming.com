import type { Metadata } from "next";
import { AdminLogin } from "@/components/results-updates/AdminLogin";

export const metadata: Metadata = { title: "Sign in · Results updates", robots: { index: false } };

export default function AdminLoginPage() {
  return <AdminLogin />;
}
