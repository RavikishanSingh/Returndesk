import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { RequestDetailView } from "@/components/request-detail-view";
import {
  DEMO_AGENT_COOKIE,
  hasDemoAgentCookie,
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
  const rawCookie = cookieStore.get(DEMO_AGENT_COOKIE)?.value;

  if (!hasDemoAgentCookie(rawCookie)) {
    redirect(`/login?next=${encodeURIComponent(`/requests/${id}`)}`);
  }

  const agent = parseDemoAgentCookie(rawCookie);

  return <RequestDetailView requestId={id} activeAgent={agent} />;
}
