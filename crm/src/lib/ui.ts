/** Shared class strings so buttons and surfaces look the same on every page. */
export const ui = {
  buttonPrimary:
    "inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-60",
  buttonSecondary:
    "inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:border-slate-400 hover:bg-slate-50 disabled:opacity-60",
  buttonQuiet:
    "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-200/60 hover:text-slate-900",
  surface: "rounded-xl border border-slate-200 bg-white",
  input:
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20",
} as const;
