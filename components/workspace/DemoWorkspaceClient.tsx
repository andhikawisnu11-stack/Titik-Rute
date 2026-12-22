"use client";

import { useMemo } from "react";
import { LocalTripAdapter } from "@/lib/storage/trip-adapter";
import { TripWorkspace, type DemoQuerySeed } from "./TripWorkspace";

export function DemoWorkspaceClient({
  initialQuery,
}: {
  initialQuery: DemoQuerySeed;
}) {
  const adapter = useMemo(() => new LocalTripAdapter(), []);
  return <TripWorkspace adapter={adapter} initialQuery={initialQuery} />;
}
