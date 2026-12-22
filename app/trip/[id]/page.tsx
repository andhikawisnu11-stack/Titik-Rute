import { notFound, redirect } from "next/navigation";
import { CloudTripClient } from "@/components/workspace/CloudTripClient";
import { AuthGuardError, requireTripAccess } from "@/lib/auth/guards";
import { fetchFullTripDraft } from "@/lib/server/trips";

export const dynamic = "force-dynamic";

export default async function CloudTripPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    notFound();
  }

  try {
    await requireTripAccess(id, ["owner", "editor", "viewer"]);
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect(`/auth/sign-in?next=/trip/${id}`);
    }
    notFound();
  }

  const data = await fetchFullTripDraft(id);
  if (!data) {
    notFound();
  }

  return (
    <CloudTripClient
      initialDraft={data.draft}
      tier={data.tier}
      maxMembers={data.maxMembers}
    />
  );
}
