"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getPool } from "@/db";
import { requireAdminConsole } from "@/lib/auth/server";
import {
  INFO_ASK_OPTIONS,
  UPDATE_ACTIONS,
  actionsForStatus,
  decisionNotice,
  parseUpdateTab,
  readEditedChanges,
  recordAndRunDecision,
  setRacePaused,
  type UpdateChanges,
} from "@/lib/crm/results-updates";

const PAGE = "/results-updates";

function back(tab: string, notice: string): never {
  revalidatePath(PAGE);
  revalidatePath("/", "layout");
  const params = new URLSearchParams();
  if (tab !== "needs_you") params.set("show", tab);
  if (notice) params.set("notice", notice);
  const query = params.toString();
  redirect(query ? `${PAGE}?${query}` : PAGE);
}

export async function decideUpdateAction(formData: FormData) {
  const access = await requireAdminConsole();
  const tab = parseUpdateTab(String(formData.get("tab") ?? ""));
  const requestId = z.string().uuid().parse(formData.get("id"));
  const action = z.enum(UPDATE_ACTIONS).parse(formData.get("decision"));
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);

  const pool = getPool();
  const found = await pool.query<{ status: string; requested: UpdateChanges }>(
    `SELECT status, requested FROM public.update_requests WHERE id = $1::uuid`,
    [requestId],
  );
  const request = found.rows[0];
  if (!request) back(tab, "That request no longer exists.");
  if (!actionsForStatus(request.status).includes(action)) {
    back(tab, "That request was already handled. Nothing was changed.");
  }

  let finalChanges: UpdateChanges | null = null;
  if (action === "approve") {
    try {
      finalChanges = readEditedChanges(formData, request.requested ?? {});
    } catch (error) {
      back(tab, error instanceof Error ? error.message : "Check the values and try again.");
    }
  }

  const result = await recordAndRunDecision(pool, {
    requestId,
    action,
    actor: access.user.name || "CRM admin",
    note,
    finalChanges,
    asks: action === "request_info" ? INFO_ASK_OPTIONS.map((o) => o.key).filter((key) => formData.get(`ask_${key}`) === "on") : undefined,
  });
  back(tab, decisionNotice(action, result));
}

export async function setRacePausedAction(formData: FormData) {
  const access = await requireAdminConsole();
  const occurrenceId = z.string().uuid().parse(formData.get("occurrence_id"));
  const paused = formData.get("paused") === "true";
  await setRacePaused(getPool(), occurrenceId, paused, access.user.name || "CRM admin");
  back("races", paused ? "Updates are paused for that race." : "That race is taking updates again.");
}
