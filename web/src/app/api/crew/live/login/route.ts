import { NextResponse } from "next/server";
import {
  secretsConfigured,
  verifyCrewPassword,
} from "@/lib/crew-auth";
import { CREW_COOKIE, crewCookieOptions, signCrewSession } from "@/lib/crew-session";
import { notifyReviewer } from "@/lib/results-updates/notify";
import { allowHitShared, clientIp, sharedCount } from "@/lib/results-updates/rate-limit";

export const dynamic = "force-dynamic";

/** Wrong passwords allowed from one network address before it has to wait. */
const WRONG_PER_ADDRESS = 10;
const WRONG_WINDOW_MS = 15 * 60 * 1000;
/** Wrong passwords from everywhere in an hour that is worth telling the timer about. */
const WRONG_EVERYWHERE_ALERT = 50;

/**
 * The crew password opens the live view and the participant update form, and
 * the form can write to RunSignup. So wrong guesses are counted: only wrong
 * ones, so a crew on shared race-day wifi is never locked out by signing in
 * correctly, and only per address, so nobody can lock the crew out from
 * somewhere else. A burst of wrong guesses from many places emails the timer.
 */
async function noteWrongPassword(ip: string): Promise<void> {
  await allowHitShared(`crew-login-wrong:${ip}`, WRONG_PER_ADDRESS, WRONG_WINDOW_MS);
  const underAlert = await allowHitShared("crew-login-wrong:everywhere", WRONG_EVERYWHERE_ALERT, 60 * 60 * 1000);
  if (underAlert) return;
  // At most one alert an hour.
  if (!(await allowHitShared("crew-login-wrong:alerted", 1, 60 * 60 * 1000))) return;
  try {
    await notifyReviewer({
      subject: "Many wrong crew passwords in the last hour",
      tone: "problem",
      status: "Heads up: someone may be guessing the crew password",
      title: "Crew sign-in",
      notes: [
        `More than ${WRONG_EVERYWHERE_ALERT} wrong crew passwords were entered on ghosttiming.com in the last hour. Each address is slowed down after ${WRONG_PER_ADDRESS} wrong tries, and nobody got in with a wrong one.`,
        "If your crew is not having trouble signing in right now, treat this as someone guessing.",
      ],
      next: "Consider changing the crew password (CREW_LIVE_PASSWORD) and giving the crew the new one.",
      noButton: true,
    });
  } catch {
    // The limit still holds without the email.
  }
}

export async function POST(req: Request) {
  if (!secretsConfigured().password) {
    return NextResponse.json(
      { error: "Crew live password is not configured." },
      { status: 503 },
    );
  }
  const ip = clientIp(req.headers);
  if ((await sharedCount(`crew-login-wrong:${ip}`)) >= WRONG_PER_ADDRESS) {
    return NextResponse.json({ error: "Too many wrong passwords from here. Wait 15 minutes and try again." }, { status: 429 });
  }
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  const password = String(body.password ?? "");
  if (!verifyCrewPassword(password)) {
    await noteWrongPassword(ip).catch(() => undefined);
    return NextResponse.json({ error: "Invalid password" }, { status: 401 });
  }
  const token = await signCrewSession();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(CREW_COOKIE, token, {
    ...crewCookieOptions,
    secure: process.env.NODE_ENV === "production",
  });
  return res;
}
