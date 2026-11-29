import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 py-12">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-[2rem] font-semibold leading-tight text-slate-900 sm:text-[2.5rem]">
          This record is gone
        </h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          The page or CRM record you asked for is missing, archived, or you do
          not have access to it.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white"
        >
          Back to dashboard
        </Link>
      </section>
    </main>
  );
}
