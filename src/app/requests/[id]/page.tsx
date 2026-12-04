import { RequestDetailView } from "@/components/request-detail-view";

export const dynamic = "force-dynamic";

interface RequestDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function RequestDetailPage({
  params,
}: RequestDetailPageProps) {
  const { id } = await params;
  return <RequestDetailView requestId={id} />;
}
