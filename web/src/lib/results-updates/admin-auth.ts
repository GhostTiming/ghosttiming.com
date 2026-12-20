import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { safeEqualSecret } from "@/lib/crew-auth";

/**
 * Michelle's review page is behind its own password (RESULTS_ADMIN_PASSWORD),
 * separate from the shared crew password, because crews must not approve
 * their own requests.
 */

export const ADMIN_COOKIE = "gt_results_admin";
const MAX_AGE_SEC = 60 * 60 * 24 * 14;

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set (min 16 chars)");
  return new TextEncoder().encode(s);
}

export function adminConfigured(): boolean {
  return Boolean(process.env.RESULTS_ADMIN_PASSWORD);
}

export function verifyAdminPassword(password: string): boolean {
  const expected = process.env.RESULTS_ADMIN_PASSWORD ?? "";
  if (!expected) return false;
  return safeEqualSecret(password, expected);
}

export async function signAdminSession(): Promise<string> {
  return new SignJWT({ role: "results_admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SEC}s`)
    .sign(secret());
}

async function verify(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.role === "results_admin";
  } catch {
    return false;
  }
}

export async function requireAdminCookie(): Promise<boolean> {
  return verify(cookies().get(ADMIN_COOKIE)?.value);
}

export async function requireAdminRequest(req: NextRequest): Promise<boolean> {
  return verify(req.cookies.get(ADMIN_COOKIE)?.value);
}

export const adminCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  maxAge: MAX_AGE_SEC,
};
