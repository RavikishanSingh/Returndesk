import { ReturnDeskDashboard } from "@/components/return-desk-dashboard";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ removed?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const resolved = await searchParams;
  const initialNotice = resolved.removed
    ? `${resolved.removed} was taken off the desk (record preserved in database).`
    : null;

  return <ReturnDeskDashboard initialNotice={initialNotice} />;
}
