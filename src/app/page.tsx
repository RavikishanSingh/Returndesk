import { cookies } from "next/headers";
import { ReturnDeskDashboard } from "@/components/return-desk-dashboard";
import {
  DEMO_AGENT_COOKIE,
  parseDemoAgentCookie,
} from "@/lib/auth/demo-session";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{ removed?: string; signedIn?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [resolved, cookieStore] = await Promise.all([searchParams, cookies()]);
  const agent = parseDemoAgentCookie(cookieStore.get(DEMO_AGENT_COOKIE)?.value);

  const initialNotice = resolved.removed
    ? `${resolved.removed} was taken off the desk.`
    : resolved.signedIn
      ? `Signed in as ${agent.name} (${agent.role}).`
      : null;

  return (
    <ReturnDeskDashboard
      initialNotice={initialNotice}
      initialAgent={agent}
    />
  );
}
