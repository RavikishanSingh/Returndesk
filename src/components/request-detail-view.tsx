'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, LogOut, RotateCcw } from 'lucide-react';
import {
  clearClientDemoAgent,
  DEFAULT_DEMO_AGENT,
  type DemoAgent,
} from '@/lib/auth/demo-session';
import { AppSidebar } from './app-sidebar';
import { RequestWorkspace } from './request-workspace';

interface RequestDetailViewProps {
  requestId: string;
  activeAgent?: DemoAgent;
}

export function RequestDetailView({
  requestId,
  activeAgent = DEFAULT_DEMO_AGENT,
}: RequestDetailViewProps) {
  const router = useRouter();

  function handleSignOut() {
    clearClientDemoAgent();
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="flex min-h-screen bg-[#f3f5f8] text-slate-900">
      <AppSidebar
        activeAgent={activeAgent}
        activeTab="detail"
        onSignOut={handleSignOut}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Bar (< lg) */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 py-3 backdrop-blur-md lg:hidden">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0b0f19] text-amber-400">
              <RotateCcw className="h-3.5 w-3.5" />
            </span>
            <ArrowLeft className="h-3.5 w-3.5 text-slate-500" />
            <span>Back to Returns</span>
          </Link>

          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </header>

        <div className="flex-1">
          <RequestWorkspace
            requestId={requestId}
            mode="page"
            defaultAgentName={activeAgent.name}
            onRemoved={(removed) => {
              router.push(`/?removed=${encodeURIComponent(removed.reference)}`);
            }}
          />
        </div>
      </div>
    </div>
  );
}
