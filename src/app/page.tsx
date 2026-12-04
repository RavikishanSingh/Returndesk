import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ReturnDeskDashboard } from "@/components/return-desk-dashboard";
import type { WorkspaceTab } from "@/components/app-sidebar";
import {
  DEMO_AGENT_COOKIE,
  hasDemoAgentCookie,
  parseDemoAgentCookie,
} from "@/lib/auth/demo-session";
import {
  RETURN_REASONS,
  RETURN_STATUSES,
  type ReturnReason,
  type ReturnStatus,
} from "@/lib/domain/returns";

export const dynamic = "force-dynamic";

interface HomePageProps {
  searchParams: Promise<{
    removed?: string;
    signedIn?: string;
    tab?: string;
    status?: string;
    reason?: string;
    new?: string;
  }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const [resolved, cookieStore] = await Promise.all([searchParams, cookies()]);
  const rawCookie = cookieStore.get(DEMO_AGENT_COOKIE)?.value;

  if (!hasDemoAgentCookie(rawCookie)) {
    redirect("/login");
  }

  const agent = parseDemoAgentCookie(rawCookie);

  const initialTab: WorkspaceTab =
    resolved.tab === "analytics"
      ? "analytics"
      : resolved.tab === "desk"
        ? "desk"
        : "dashboard";

  const initialStatuses: ReturnStatus[] = resolved.status
    ? resolved.status
        .split(",")
        .map((s) => s.trim())
        .filter((s): s is ReturnStatus =>
          (RETURN_STATUSES as readonly string[]).includes(s)
        )
    : [];

  const initialReason: ReturnReason | "" =
    resolved.reason &&
    (RETURN_REASONS as readonly string[]).includes(resolved.reason)
      ? (resolved.reason as ReturnReason)
      : "";

  const initialNotice = resolved.removed
    ? `${resolved.removed} was taken off the desk.`
    : resolved.signedIn
      ? `Welcome back, ${agent.name}.`
      : null;

  return (
    <ReturnDeskDashboard
      initialNotice={initialNotice}
      initialAgent={agent}
      initialTab={initialTab}
      initialStatuses={initialStatuses}
      initialReason={initialReason}
      initialCreateOpen={resolved.new === "1"}
    />
  );
}
