'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import {
  DEMO_AGENTS,
  writeClientDemoAgent,
  type DemoAgent,
} from '@/lib/auth/demo-session';
import { CustomerAvatar } from '@/components/status-badge';

export default function DemoLoginPage() {
  const router = useRouter();
  const [selectedAgent, setSelectedAgent] = useState<DemoAgent>(DEMO_AGENTS[0]);
  const [email, setEmail] = useState(DEMO_AGENTS[0].email);
  const [password, setPassword] = useState('returndesk-demo-2026');
  const [displayName, setDisplayName] = useState(DEMO_AGENTS[0].name);
  const [signingIn, setSigningIn] = useState(false);

  function selectPersona(agent: DemoAgent) {
    setSelectedAgent(agent);
    setEmail(agent.email);
    setDisplayName(agent.name);
  }

  function completeDemoLogin(agent: DemoAgent) {
    setSigningIn(true);
    writeClientDemoAgent(agent);
    router.push('/?signedIn=1');
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = displayName.trim() || selectedAgent.name;
    const trimmedEmail = email.trim() || selectedAgent.email;
    const matchedPreset = DEMO_AGENTS.find(
      (a) => a.email.toLowerCase() === trimmedEmail.toLowerCase()
    );

    completeDemoLogin({
      id: matchedPreset?.id ?? 'custom',
      name: trimmedName,
      email: trimmedEmail,
      role: matchedPreset?.role ?? 'Support Agent',
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f3f5f8] lg:flex-row">
      {/* Left Brand / Editorial Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-[#0b0f19] px-6 py-8 text-white lg:w-[46%] lg:px-12 lg:py-12">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-amber-400/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-sky-500/10 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/20">
              <RotateCcw className="h-5 w-5 stroke-[2.25]" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-white">
                ReturnDesk
              </span>
              <span className="block text-[11px] text-slate-400">
                Support Operations
              </span>
            </div>
          </Link>

          <Link
            href="/"
            className="rounded-lg border border-slate-700/80 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            Back to Desk
          </Link>
        </div>

        <div className="relative z-10 my-10 space-y-6 lg:my-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">
            <Sparkles className="h-3.5 w-3.5" />
            <span>Interactive Demo Workspace</span>
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Resolve returns, replacements &amp; refunds with zero guesswork.
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-slate-300">
            Pick a support agent profile to enter the operations desk. Every status transition, approval decision, and customer note is automatically attributed to your active session.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <p className="mt-2 text-xs font-semibold text-white">
                Guided Approvals
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Refunds, replacements &amp; store credits validated at every step.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <CheckCircle2 className="h-4 w-4 text-amber-400" />
              <p className="mt-2 text-xs font-semibold text-white">
                Clean Triage Flow
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Split-pane workbench, quick search &amp; stage filters.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <UserCheck className="h-4 w-4 text-sky-400" />
              <p className="mt-2 text-xs font-semibold text-white">
                Audit Timeline
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Chronological notes and event history on every ticket.
              </p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-500">
          ReturnDesk Operations Suite · Demo environment preloaded with sample store orders
        </p>
      </div>

      {/* Right Sign-In Card */}
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xl shadow-slate-900/5 sm:p-8">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Sign in to ReturnDesk
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Choose a quick demo persona or sign in with the pre-filled demo credentials.
            </p>
          </div>

          {/* 1-Click Persona Selector */}
          <div className="mt-5">
            <span className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              Demo Team Personas
            </span>
            <div className="mt-2 space-y-2">
              {DEMO_AGENTS.map((agent) => {
                const isSelected = selectedAgent.id === agent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => selectPersona(agent)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      isSelected
                        ? 'border-slate-900 bg-slate-900/5 ring-2 ring-slate-900/10'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <CustomerAvatar name={agent.name} size="md" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {agent.name}
                        </p>
                        <p className="truncate text-xs text-slate-500">
                          {agent.role}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        isSelected
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isSelected ? 'Selected' : 'Select'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5 border-t border-slate-100 pt-5">
            <div>
              <label
                htmlFor="demo-agent-name"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Agent Display Name
              </label>
              <input
                id="demo-agent-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              />
            </div>

            <div>
              <label
                htmlFor="demo-email"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Work Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="demo-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="demo-password"
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Demo Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="demo-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0b0f19] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
            >
              <span>{signingIn ? 'Entering Desk…' : 'Sign in to Dashboard'}</span>
              <ArrowRight className="h-4 w-4 text-amber-400" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
