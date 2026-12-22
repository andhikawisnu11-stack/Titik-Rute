import { DemoWorkspaceClient } from "@/components/workspace/DemoWorkspaceClient";

interface DemoPageProps {
  searchParams: Promise<{
    to?: string;
    from?: string;
    fromName?: string;
    fromTz?: string;
    days?: string;
    pax?: string;
    stay?: string;
    vibe?: string;
    template?: string;
    date?: string;
  }>;
}

export default async function DemoPage({ searchParams }: DemoPageProps) {
  const params = await searchParams;
  return (
    <DemoWorkspaceClient
      initialQuery={{
        templateSlug: params.template,
        to: params.to,
        from: params.from,
        fromName: params.fromName,
        fromTz: params.fromTz,
        days: params.days,
        pax: params.pax,
        stay: params.stay,
        vibe: params.vibe,
        date: params.date,
      }}
    />
  );
}
