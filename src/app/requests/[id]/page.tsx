import { cookies } from "next/headers";
import { RequestDetailView } from "@/components/request-detail-view";
import {
  DEMO_AGENT_COOKIE,
  parseDemoAgentCookie,
} from "@/lib/auth/demo-session";

export const dynamic = "force-dynamic";

interface RequestDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function RequestDetailPage({
  params,
}: RequestDetailPageProps) {
  const [{ id }, cookieStore] = await Promise.all([params, cookies()]);
  const agent = parseDemoAgentCookie(cookieStore.get(DEMO_AGENT_COOKIE)?.value);

  return <RequestDetailView requestId={id} defaultAgentName={agent.name} />;
}
