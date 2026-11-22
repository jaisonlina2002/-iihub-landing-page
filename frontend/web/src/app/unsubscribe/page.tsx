'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { apiClient, getErrorMessage } from '@/shared/api-client/client';
import { AuthScreenSkeleton } from '@/shared/layout/PageSkeletons';

type State = 'idle' | 'working' | 'done' | { error: string };

/** The page behind the "Stop these emails" link in the daily digest. One click, no sign-in. */
function UnsubscribeView() {
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<State>('idle');

  const confirm = async () => {
    setState('working');
    try {
      await apiClient.post('/api/notifications/unsubscribe', { token });
      setState('done');
    } catch (error) {
      setState({ error: getErrorMessage(error) });
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <div className="w-full rounded-2xl border border-line-strong bg-white p-6 text-center shadow-[0_1px_3px_rgba(30,27,75,0.08)]">
        <h1 className="font-heading text-xl font-bold text-[#1E1B4B]">
          {state === 'done' ? 'You are unsubscribed' : 'Stop the daily digest?'}
        </h1>
        {state === 'done' ? (
          <p className="mt-3 text-sm text-slate-600">
            We will not send the daily digest again. You can switch it back on any time in Settings.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-slate-600">
              You will stop getting the daily email about your alerts. Your alerts and the bell stay as they are.
            </p>
            {typeof state === 'object' ? (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {state.error}
              </p>
            ) : null}
            <button
              type="button"
              disabled={!token || state === 'working'}
              onClick={() => void confirm()}
              className="mt-5 min-h-[40px] cursor-pointer rounded-full bg-primary px-6 text-sm font-semibold text-white hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {state === 'working' ? 'Stopping…' : 'Stop the digest'}
            </button>
            {!token ? <p className="mt-3 text-xs text-slate-500">This link is incomplete. Use Settings instead.</p> : null}
          </>
        )}
        <p className="mt-5 text-xs">
          <Link href="/settings" className="font-semibold text-primary hover:underline">
            Go to Settings
          </Link>
        </p>
      </div>
    </main>
  );
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={<AuthScreenSkeleton variant="card" />}>
      <UnsubscribeView />
    </Suspense>
  );
}
