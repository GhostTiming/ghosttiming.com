import { checkBotId } from "botid/server";
import { allowHitShared } from "./rate-limit";

/**
 * The "are you human" check on the public forms (Michelle, Dec 20, 2026: an
 * easy one). It is Vercel BotID: invisible, nothing for the runner to tick or
 * solve. The page loads a small script (see app/results/update/layout.tsx)
 * and each protected submission carries its verdict.
 *
 * It is deliberately forgiving, because no check like this is perfect and a
 * runner must never be locked out on race day:
 * - if the check itself can't run, the submission is treated as a person's;
 * - a submission flagged as automated is still let through while there are
 *   only a few of them (FLAGGED_PER_HOUR across the whole site), so one
 *   misjudged runner gets through, and a flood does not.
 */
const FLAGGED_PER_HOUR = 30;

export async function looksHuman(): Promise<boolean> {
  try {
    const verdict = await checkBotId();
    return !verdict.isBot;
  } catch (err) {
    console.error("[results-updates] human check could not run", err instanceof Error ? err.message : err);
    return true;
  }
}

/** May this public form submission go ahead? `form` names the form in the logs (no personal details). */
export async function allowSubmission(form: string): Promise<boolean> {
  if (await looksHuman()) return true;
  const allowed = await allowHitShared("flagged-as-automated", FLAGGED_PER_HOUR, 60 * 60 * 1000);
  console.warn(`[results-updates] human check flagged a ${form} submission; ${allowed ? "let through (under the hourly allowance)" : "refused"}`);
  return allowed;
}
