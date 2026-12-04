/**
 * Lightweight UI session cookie holding the signed-in support agent's identity.
 * Used solely for UI routing and audit-trail actor attribution; `/api/*` remains directly callable.
 */
export interface DemoAgent {
  id: string;
  name: string;
  email: string;
  role: string;
}

export const DEMO_AGENTS: readonly DemoAgent[] = [
  {
    id: 'priya',
    name: 'Priya Nair',
    email: 'priya.nair@returndesk.demo',
    role: 'Support Team Lead',
  },
  {
    id: 'marcus',
    name: 'Marcus Vance',
    email: 'marcus.vance@returndesk.demo',
    role: 'Returns Specialist',
  },
  {
    id: 'jordan',
    name: 'Jordan Lee',
    email: 'jordan.lee@returndesk.demo',
    role: 'Customer Care Agent',
  },
] as const;

export const DEFAULT_DEMO_AGENT: DemoAgent = DEMO_AGENTS[0];
export const DEMO_AGENT_COOKIE = 'returndesk_agent';

export function hasDemoAgentCookie(rawValue?: string | null): boolean {
  if (!rawValue) return false;
  try {
    const decoded = decodeURIComponent(rawValue);
    const parsed = JSON.parse(decoded) as Partial<DemoAgent>;
    return Boolean(parsed.name && parsed.email);
  } catch {
    return false;
  }
}

export function parseDemoAgentCookie(rawValue?: string | null): DemoAgent {
  if (!rawValue) return DEFAULT_DEMO_AGENT;
  try {
    const decoded = decodeURIComponent(rawValue);
    const parsed = JSON.parse(decoded) as Partial<DemoAgent>;
    if (parsed.name && parsed.email && parsed.role) {
      return {
        id: parsed.id ?? 'custom',
        name: parsed.name,
        email: parsed.email,
        role: parsed.role,
      };
    }
  } catch {
    // Fall back to default persona
  }
  return DEFAULT_DEMO_AGENT;
}

export function writeClientDemoAgent(agent: DemoAgent): void {
  if (typeof document === 'undefined') return;
  const value = encodeURIComponent(JSON.stringify(agent));
  document.cookie = `${DEMO_AGENT_COOKIE}=${value}; path=/; max-age=${60 * 60 * 24 * 7}; samesite=lax`;
}

export function clearClientDemoAgent(): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${DEMO_AGENT_COOKIE}=; path=/; max-age=0; samesite=lax`;
}
