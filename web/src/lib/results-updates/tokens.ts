import { SignJWT, jwtVerify } from "jose";

/** Signed, single-purpose link a runner clicks to confirm their request. */

const CONFIRM_MAX_AGE_SEC = 60 * 60 * 24;

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET must be set (min 16 chars)");
  return new TextEncoder().encode(s);
}

export async function signConfirmToken(requestId: string): Promise<string> {
  return new SignJWT({ purpose: "results_update_confirm", rid: requestId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${CONFIRM_MAX_AGE_SEC}s`)
    .sign(secret());
}

export async function verifyConfirmToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    if (payload.purpose !== "results_update_confirm" || typeof payload.rid !== "string") return null;
    return payload.rid;
  } catch {
    return null;
  }
}
