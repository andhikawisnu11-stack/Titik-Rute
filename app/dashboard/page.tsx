import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { FloatingNavbar } from "@/components/FloatingNavbar";
import { AuthGuardError, requireSession } from "@/lib/auth/guards";
import { fetchDashboardData } from "@/lib/server/trips";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  let session;
  try {
    session = await requireSession();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/auth/sign-in?next=/dashboard");
    }
    throw err;
  }

  const data = await fetchDashboardData(session.user.id);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <FloatingNavbar isHome={false} />
      <main
        id="konten-utama"
        className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 pt-24 md:pt-28 pb-28 md:pb-20"
      >
        <DashboardClient
          userName={session.user.name}
          isAdmin={session.isAdmin}
          trips={data.trips}
          entitlements={data.entitlements}
          templates={data.templates}
        />
      </main>
    </div>
  );
}
