"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { inputClass } from "./fields";

export function AdminLogin() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/updates/admin/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || "Wrong password.");
      router.replace("/admin/updates");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={(e) => void onSubmit(e)} className="w-full max-w-sm rounded-xl border border-border bg-card p-6">
        <h1 className="text-2xl font-semibold">Results updates</h1>
        <label className="mt-4 block text-sm text-muted">
          Password
          <input type="password" className={inputClass} value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </label>
        {error ? <p className="mt-3 text-sm text-red-400">{error}</p> : null}
        <button type="submit" disabled={busy} className="mt-4 min-h-11 w-full rounded-md bg-accent text-white disabled:opacity-60">
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </div>
  );
}
