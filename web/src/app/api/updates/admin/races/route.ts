import { eq } from "drizzle-orm";
import { customAlphabet } from "nanoid";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { updateRaces } from "@/db/schema";
import { requireAdminRequest } from "@/lib/results-updates/admin-auth";
import { listRaces, readAwardConfig } from "@/lib/results-updates/engine";
import { handleError, jsonError } from "@/lib/results-updates/http";
import { getRace } from "@/lib/results-updates/runsignup";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const newCode = customAlphabet("23456789abcdefghjkmnpqrstuvwxyz", 8);

export async function GET(req: NextRequest) {
  if (!(await requireAdminRequest(req))) return jsonError("Not signed in.", 401);
  try {
    const races = await listRaces();
    return NextResponse.json({
      ok: true,
      races: races.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        provider_race_id: r.providerRaceId,
        award_config: readAwardConfig(r.awardConfig),
        accept_crew: r.acceptCrew,
        accept_runners: r.acceptRunners,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}

/** Add a RunSignup race (by race id), or change one's award settings and switches. */
export async function POST(req: NextRequest) {
  if (!(await requireAdminRequest(req))) return jsonError("Not signed in.", 401);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const awardConfig = readAwardConfig(body.award_config);
  const acceptCrew = Boolean(body.accept_crew);
  const acceptRunners = Boolean(body.accept_runners);
  try {
    if (typeof body.id === "string" && /^[0-9a-f-]{36}$/.test(body.id)) {
      const updated = await db
        .update(updateRaces)
        .set({ awardConfig, acceptCrew, acceptRunners, updatedAt: new Date() })
        .where(eq(updateRaces.id, body.id))
        .returning({ id: updateRaces.id });
      if (!updated.length) return jsonError("Unknown race.", 404);
      return NextResponse.json({ ok: true, id: updated[0].id });
    }
    const providerRaceId = String(body.provider_race_id ?? "").trim();
    if (!/^\d{3,10}$/.test(providerRaceId)) return jsonError("Enter the RunSignup race ID (the number in the race's URL).");
    const existing = await db.select({ id: updateRaces.id }).from(updateRaces).where(eq(updateRaces.providerRaceId, providerRaceId));
    if (existing.length) return jsonError("That race is already set up.", 409);
    const race = await getRace(providerRaceId);
    const [row] = await db
      .insert(updateRaces)
      .values({ code: newCode(), provider: "runsignup", providerRaceId, name: race.name, awardConfig, acceptCrew, acceptRunners })
      .returning({ id: updateRaces.id });
    return NextResponse.json({ ok: true, id: row.id });
  } catch (err) {
    return handleError(err);
  }
}
