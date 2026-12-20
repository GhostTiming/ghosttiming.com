import { NextResponse } from "next/server";
import { RunSignupError } from "./runsignup";

export function jsonError(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** Turn provider/setup failures into a short message without leaking details. */
export function handleError(err: unknown) {
  if (err instanceof RunSignupError) {
    return jsonError(err.setup ? "Results updates aren't connected to RunSignup yet." : "RunSignup didn't answer. Try again in a minute.", 503);
  }
  console.error("[results-updates]", err instanceof Error ? err.message : err);
  return jsonError("Something went wrong. Try again in a minute.", 500);
}
