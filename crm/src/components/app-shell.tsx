import { stopViewAsUserAction } from "@/app/admin-actions";
import { GlobalSearch } from "@/components/global-search";
import { GmailAutoSync } from "@/components/google/gmail-auto-sync";
import { GoogleConnectionControl } from "@/components/google/google-connection-control";
import { GoogleSessionProvider } from "@/components/google/google-session-provider";
import { HeaderMoreNav } from "@/components/header-more-nav";
import { MobileShell } from "@/components/mobile-shell";
import { NavigationProgress } from "@/components/navigation-progress";
import { PendingSubmitButton } from "@/components/pending-submit-button";
import { PrimaryNav } from "@/components/shell/primary-nav";
import { UserMenu } from "@/components/shell/user-menu";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { CrmUser } from "@/db/schema";
import { GHOST_TIMING_LOGO_WHITE } from "@/lib/branding";
import type { GoogleConnectionRow } from "@/lib/crm/google-sync";

export function AppShell({
  user,
  displayRole,
  canAccessOperations,
  canAccessProspecting,
  canAccessTasks,
  canAccessGoogle,
  canAccessAdminConsole,
  viewingAs,
  googleClientId,
  googleConnections,
  newInquiries,
  updatesNeedingYou,
  children,
}: {
  user: CrmUser;
  displayRole: string;
  canAccessOperations: boolean;
  canAccessProspecting: boolean;
  canAccessTasks: boolean;
  canAccessGoogle: boolean;
  canAccessAdminConsole: boolean;
  viewingAs: { email: string; role: string } | null;
  googleClientId: string;
  googleConnections: GoogleConnectionRow[];
  newInquiries: number | null;
  updatesNeedingYou: number | null;
  children: ReactNode;
}) {
  return (
    <GoogleSessionProvider
      clientId={googleClientId}
      userId={user.id}
      initialConnections={googleConnections}
      initialSendGoogleSub={user.defaultSendGoogleSub}
      initialCalendarGoogleSub={user.defaultCalendarGoogleSub}
    >
      {canAccessGoogle ? <GmailAutoSync /> : null}
    <div className="min-h-screen min-w-0 overflow-x-clip">
      <NavigationProgress />
      <header className="sticky top-0 z-40 bg-slate-950 text-white">
        <div className="mx-auto hidden h-14 max-w-screen-2xl items-stretch gap-6 px-6 md:flex">
          <Link
            href="/dashboard"
            suppressHydrationWarning
            className="flex shrink-0 items-center gap-2.5"
          >
            <Image
              src={GHOST_TIMING_LOGO_WHITE}
              alt=""
              width={40}
              height={40}
              className="h-8 w-auto"
              priority
            />
            <span className="font-display text-xl font-semibold leading-none">Ghost Timing</span>
          </Link>
          <PrimaryNav
            items={[
              { href: "/dashboard", label: "Dashboard" },
              ...(canAccessOperations ? [{ href: "/bookings", label: "Bookings" }] : []),
              ...(canAccessProspecting ? [{ href: "/prospecting", label: "Prospecting" }] : []),
              ...(canAccessTasks ? [{ href: "/tasks", label: "Tasks" }] : []),
              ...(newInquiries !== null
                ? [{ href: "/website", label: "Website", badge: newInquiries }]
                : []),
              ...(updatesNeedingYou !== null
                ? [{ href: "/results-updates", label: "Results updates", badge: updatesNeedingYou }]
                : []),
            ]}
          >
            <HeaderMoreNav
              canAccessOperations={canAccessOperations}
              canAccessProspecting={canAccessProspecting}
            />
          </PrimaryNav>
          <div className="ml-auto flex items-center gap-2">
            <GlobalSearch />
            {canAccessGoogle ? <GoogleConnectionControl /> : null}
            <UserMenu
              name={user.name}
              role={displayRole}
              canAccessAdminConsole={canAccessAdminConsole}
            />
          </div>
        </div>        <MobileShell
          userName={user.name}
          displayRole={displayRole}
          canAccessOperations={canAccessOperations}
          canAccessProspecting={canAccessProspecting}
          canAccessTasks={canAccessTasks}
          canAccessGoogle={canAccessGoogle}
          canAccessAdminConsole={canAccessAdminConsole}
          newInquiries={newInquiries}
          updatesNeedingYou={updatesNeedingYou}
          search={<GlobalSearch />}
        />
      </header>
      {viewingAs ? (
        <div className="border-b border-amber-300 bg-amber-100 text-amber-950" role="status">
          <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
            <p className="text-sm">
              Viewing as <span className="font-semibold">{viewingAs.email}</span>
              {" "}({viewingAs.role})
            </p>
            <form action={stopViewAsUserAction}>
              <PendingSubmitButton
                className="rounded-lg bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white"
                pendingLabel="Exiting…"
              >
                Exit view
              </PendingSubmitButton>
            </form>
          </div>
        </div>
      ) : null}
      <main className="mx-auto min-w-0 max-w-screen-2xl overflow-x-clip px-4 py-4 pb-24 md:px-6 md:py-6 md:pb-6">
        {children}
      </main>
    </div>
    </GoogleSessionProvider>
  );
}
