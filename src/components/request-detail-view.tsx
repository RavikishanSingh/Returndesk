'use client';

import { useRouter } from 'next/navigation';
import { RequestWorkspace } from './request-workspace';

interface RequestDetailViewProps {
  requestId: string;
}

export function RequestDetailView({ requestId }: RequestDetailViewProps) {
  const router = useRouter();

  return (
    <div className="min-h-screen bg-[#f6f7f9] text-slate-900">
      <RequestWorkspace
        requestId={requestId}
        mode="page"
        onRemoved={(removed) => {
          router.push(`/?removed=${encodeURIComponent(removed.reference)}`);
        }}
      />
    </div>
  );
}
