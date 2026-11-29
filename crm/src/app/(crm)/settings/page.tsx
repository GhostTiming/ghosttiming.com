import Link from "next/link";

import {
  updateGoogleAccountDefaultsAction,
  updateUserProfileAction,
} from "@/app/settings-actions";
import { EmailSignatureManager } from "@/components/email-signature-manager";
import { EmailTemplateManager } from "@/components/email-template-manager";
import { GoogleConnectionControl } from "@/components/google/google-connection-control";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { PageHeader } from "@/components/page-header";
import { disconnectRaceRosterAccountAction } from "@/app/race-roster-connect-actions";
import { disconnectRunSignupAccountAction } from "@/app/runsignup-actions";
import { ConnectRaceRosterForm } from "@/components/connect-race-roster-form";
import { getPool } from "@/db";
import { getAccessContext } from "@/lib/auth/server";
import { listUserEmailSignatures } from "@/lib/crm/email-signatures";
import { listUserEmailTemplates } from "@/lib/crm/email-templates";
import {
  GOOGLE_PUBLIC_CONNECTION_SELECT,
  type GoogleConnectionRow,
} from "@/lib/crm/google-sync";
import {
  listRaceRosterAccounts,
  raceRosterConnectConfigured,
} from "@/lib/race-roster/accounts";
import { listRunSignupAccounts } from "@/lib/runsignup/accounts";
import { runSignupOAuthConfigured } from "@/lib/runsignup/oauth";

export const metadata = { title: "Settings" };

const field = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ runsignup_oauth?: string; runsignup_oauth_error?: string }>;
}) {
  const access = await getAccessContext();
  const params = await searchParams;
  const googleRows = access.canAccessGoogle
    ? (
        await getPool().query<GoogleConnectionRow>(
          `${GOOGLE_PUBLIC_CONNECTION_SELECT}
           WHERE user_id = $1::uuid
           ORDER BY connected_at ASC`,
          [access.user.id],
        )
      ).rows
    : [];
  const linked = googleRows.filter((row) => row.has_offline_grant);
  const sendDefault =
    linked.find((row) => row.google_sub === access.user.defaultSendGoogleSub)?.google_sub ??
    linked[0]?.google_sub ??
    "";
  const calendarDefault =
    linked.find((row) => row.google_sub === access.user.defaultCalendarGoogleSub)?.google_sub ??
    linked[0]?.google_sub ??
    "";
  const [emailTemplates, emailSignatures, runSignupAccounts, raceRosterAccounts] =
    await Promise.all([
      listUserEmailTemplates(access.user.id),
      listUserEmailSignatures(access.user.id),
      access.canAccessAdminConsole ? listRunSignupAccounts() : Promise.resolve([]),
      access.canAccessAdminConsole ? listRaceRosterAccounts() : Promise.resolve([]),
    ]);

  const sections = [
    { id: "profile", label: "Profile" },
    ...(access.canAccessGoogle ? [{ id: "google", label: "Google" }] : []),
    ...(access.canAccessAdminConsole
      ? [
          { id: "runsignup", label: "RunSignUp" },
          { id: "race-roster", label: "Race Roster" },
        ]
      : []),
    { id: "templates", label: "Crew email templates" },
    { id: "signatures", label: "Email signatures" },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title="Settings" description="Your profile, connected accounts and email setup." />
      <div className="grid gap-8 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-20 space-y-0.5 text-sm">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded-md px-3 py-1.5 font-medium text-slate-600 hover:bg-white hover:text-slate-900"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 space-y-6">
      <form
        action={updateUserProfileAction}
        id="profile"
        className="grid scroll-mt-20 gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:grid-cols-2"
      >
        <h2 className="text-lg font-bold text-slate-950 sm:col-span-2">Profile</h2>
        <label className="text-sm">
          First name
          <input
            name="firstName"
            className={field}
            defaultValue={access.user.firstName ?? ""}
            autoComplete="given-name"
          />
        </label>
        <label className="text-sm">
          Last name
          <input
            name="lastName"
            className={field}
            defaultValue={access.user.lastName ?? ""}
            autoComplete="family-name"
          />
        </label>
        <label className="text-sm sm:col-span-2">
          Phone
          <input
            name="phone"
            type="tel"
            className={field}
            defaultValue={access.user.phone ?? ""}
            autoComplete="tel"
          />
        </label>
        <p className="text-sm text-slate-500 sm:col-span-2">
          Sign-in email: <span className="font-medium text-slate-800">{access.user.email}</span>
        </p>
        <div className="flex justify-end sm:col-span-2">
          <PendingSubmitButton className="rounded-lg bg-brand-700 px-5 py-2 text-sm font-semibold text-white">
            Save profile
          </PendingSubmitButton>
        </div>
      </form>

      {access.canAccessGoogle ? (
        <section id="google" className="scroll-mt-20 space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-bold text-slate-950">Google</h2>
          <p className="text-sm text-slate-600">
            Pick which mailbox sends CRM email and which one owns Calendar invites.
          </p>
          {googleRows.length ? (
            <form action={updateGoogleAccountDefaultsAction} className="space-y-4">
              <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                {googleRows.map((row) => (
                  <li key={row.google_sub} className="grid gap-3 px-4 py-3 sm:grid-cols-[1fr_auto_auto]">
                    <div>
                      <p className="font-medium text-slate-950">{row.google_email}</p>
                      <p className="text-xs text-slate-500">
                        Gmail {row.gmail_status}
                        {" · "}
                        Calendar {row.calendar_status}
                        {row.calendar_summary ? ` · ${row.calendar_summary}` : ""}
                        {row.has_offline_grant ? "" : " · needs Finish Google link"}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="sendGoogleSub"
                        value={row.google_sub}
                        defaultChecked={row.google_sub === sendDefault}
                        disabled={!row.has_offline_grant}
                      />
                      Default send
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="calendarGoogleSub"
                        value={row.google_sub}
                        defaultChecked={row.google_sub === calendarDefault}
                        disabled={!row.has_offline_grant}
                      />
                      Default calendar
                    </label>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <PendingSubmitButton
                  className="rounded-lg bg-slate-950 px-5 py-2 text-sm font-semibold text-white"
                  disabled={!linked.length}
                >
                  Save Google defaults
                </PendingSubmitButton>
              </div>
            </form>
          ) : (
            <p className="text-sm text-slate-600">
              No lasting Google links yet. Connect Google below, then come back to
              set defaults.
            </p>
          )}
          <GoogleConnectionControl variant="inline" />
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Google Gmail and Calendar are not enabled for this role.{" "}
          <Link href="/dashboard" className="font-semibold text-brand-700">
            Back to dashboard
          </Link>
        </p>
      )}

      {access.canAccessAdminConsole ? (
        <section id="runsignup" className="scroll-mt-20 space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-bold text-slate-950">RunSignUp accounts</h2>
          <p className="text-sm text-slate-600">
            Sign in to a RunSignUp account that can see unpublished races. Catalog
            search then includes those private races along with the public ones.
          </p>
          {params.runsignup_oauth === "error" && params.runsignup_oauth_error ? (
            <p className="text-sm text-red-700" role="alert">
              {params.runsignup_oauth_error}
            </p>
          ) : null}
          {params.runsignup_oauth === "connected" ? (
            <p className="text-sm text-emerald-800">RunSignUp account linked.</p>
          ) : null}
          {runSignupAccounts.length ? (
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              {runSignupAccounts.map((account) => (
                <li key={account.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="font-medium text-slate-950">
                      {account.display_name || account.email || "RunSignUp account"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {account.email ? `${account.email} · ` : ""}
                      {account.status}
                      {account.last_error ? ` · ${account.last_error}` : ""}
                    </p>
                  </div>
                  <form action={disconnectRunSignupAccountAction}>
                    <input type="hidden" name="accountId" value={account.id} />
                    <PendingSubmitButton className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-700">
                      Disconnect
                    </PendingSubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">No RunSignUp account is linked yet.</p>
          )}
          {runSignupOAuthConfigured() ? (
            <a
              href="/api/runsignup/oauth/start?returnTo=/settings"
              className="inline-flex rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white"
            >
              {runSignupAccounts.length ? "Add another RunSignUp account" : "Connect RunSignUp"}
            </a>
          ) : (
            <p className="text-sm text-slate-600">
              Create an OAuth client at runsignup.com/Profile/OAuth2/ListClients with read
              access, then set RUNSIGNUP_OAUTH_CLIENT_ID and RUNSIGNUP_OAUTH_CLIENT_SECRET.
              Register the redirect https://crm.ghosttiming.com/api/runsignup/oauth/callback.
            </p>
          )}
        </section>
      ) : null}

      {access.canAccessAdminConsole ? (
        <section id="race-roster" className="scroll-mt-20 space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-bold text-slate-950">Race Roster account</h2>
          <p className="text-sm text-slate-600">
            Connect the Race Roster timer login so Admin can sync Race Roster events into
            the catalog. Matching a booking still uses the normal catalog search.
          </p>
          {raceRosterAccounts.length ? (
            <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              {raceRosterAccounts.map((account) => (
                <li key={account.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="font-medium text-slate-950">
                      {account.display_name || account.username}
                    </p>
                    <p className="text-xs text-slate-500">
                      {account.username} · {account.status}
                      {account.last_error ? ` · ${account.last_error}` : ""}
                    </p>
                  </div>
                  <form action={disconnectRaceRosterAccountAction}>
                    <input type="hidden" name="accountId" value={account.id} />
                    <PendingSubmitButton className="rounded-lg px-3 py-1.5 text-xs font-semibold text-red-700">
                      Disconnect
                    </PendingSubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-600">No Race Roster account is linked yet.</p>
          )}
          {raceRosterConnectConfigured() ? (
            <ConnectRaceRosterForm hasAccount={raceRosterAccounts.length > 0} />
          ) : (
            <p className="text-sm text-slate-600">
              Set RACE_ROSTER_CLIENT_ID and RACE_ROSTER_CLIENT_SECRET on the server, then
              connect the timer account email and password here.
            </p>
          )}
        </section>
      ) : null}
      <div id="templates" className="scroll-mt-20">
        <EmailTemplateManager templates={emailTemplates} />
      </div>
      <div id="signatures" className="scroll-mt-20">
        <EmailSignatureManager signatures={emailSignatures} />
      </div>
        </div>
      </div>
    </div>
  );
}