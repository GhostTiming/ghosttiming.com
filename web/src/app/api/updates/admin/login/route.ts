import { NextResponse } from "next/server";
import { ADMIN_COOKIE, adminConfigured, adminCookieOptions, signAdminSession, verifyAdminPassword } from "@/lib/results-updates/admin-auth";
import { jsonError } from "@/lib/results-updates/http";
import { allowHit, clientIp } from "@/lib/results-updates/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!adminConfigured()) return jsonError("RESULTS_ADMIN_PASSWORD is not set.", 503);
  if (!allowHit(`admin-login:${clientIp(req.headers)}`, 10, 15 * 60 * 1000)) return jsonError("Too many tries. Wait 15 minutes.", 429);
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!verifyAdminPassword(String(body.password ?? ""))) return jsonError("Wrong password.", 401);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, await signAdminSession(), { ...adminCookieOptions, secure: process.env.NODE_ENV === "production" });
  return res;
}
