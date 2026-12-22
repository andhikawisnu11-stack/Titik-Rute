import { redirect } from "next/navigation";
import { AuthPanel } from "@/components/auth/AuthPanel";
import { FloatingNavbar } from "@/components/FloatingNavbar";
import { getSafeSession, isAuthConfigured } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

interface AuthPageProps {
  params: Promise<{ path: string }>;
  searchParams: Promise<{ next?: string; from?: string }>;
}

export default async function AuthPathPage({
  params,
  searchParams,
}: AuthPageProps) {
  await params;
  const query = await searchParams;
  const nextPath =
    query.next || (query.from === "demo" ? "/dashboard?import=demo" : "/dashboard");

  const { user } = await getSafeSession();
  if (user) {
    redirect(nextPath.startsWith("/") ? nextPath : "/dashboard");
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <FloatingNavbar isHome={false} />
      <main
        id="konten-utama"
        className="w-full max-w-[480px] mx-auto px-4 sm:px-6 pt-28 md:pt-32 pb-28 md:pb-20"
      >
        <AuthPanel authReady={isAuthConfigured()} nextPath={nextPath} />
      </main>
    </div>
  );
}
