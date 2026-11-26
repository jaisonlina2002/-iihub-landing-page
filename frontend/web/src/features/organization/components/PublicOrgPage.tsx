'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import FollowButton from '@/features/relationship/components/FollowButton';
import MessageButton from '@/features/messaging/components/MessageButton';
import { OrgPageSkeleton } from '@/shared/layout/PageSkeletons';
import BackButton from '@/shared/ui/BackButton';

import JoinInstitutionBar from './JoinInstitutionBar';
import OrgPage from './OrgPage';
import { displayMessage } from '@shared/api/user-message';
import {
  OrgProfileError,
  getPublicPage,
  type OrgKind,
  type PublicPage,
} from '@/features/organization/api/orgProfile';

/**
 * An organisation or institution page as every signed-in platform user sees
 * it, at /company/<slug> and /institution/<slug>. Only Home and About are
 * shown. The Dashboard and the account controls belong to the page's own admin
 * and live on /org/landing; an admin who opens their own public page gets a
 * link there instead.
 */
export default function PublicOrgPage({ kind, slug }: { kind: OrgKind; slug: string }) {
  const [page, setPage] = useState<PublicPage | null>(null);
  const [error, setError] = useState<OrgProfileError | null>(null);

  useEffect(() => {
    let cancelled = false;
    getPublicPage(kind, slug)
      .then((data) => {
        if (!cancelled) setPage(data);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(
            e instanceof OrgProfileError
              ? e
              : new OrgProfileError('Something went wrong. Please try again.'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [kind, slug]);

  if (error) {
    const signedOut = error.status === 401;
    return (
      <main className="min-h-screen w-full bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
          <BackButton fallback="/feed" />
        </div>
        <div className="mx-auto flex min-h-[calc(100vh-80px)] max-w-md items-center justify-center px-4">
          <section className="w-full space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <h1 className="font-heading text-xl font-extrabold text-slate-900">
              {signedOut ? 'Sign in to view this page' : error.status === 404 ? 'Page not found' : 'Something went wrong'}
            </h1>
            <p role="alert" className="text-sm text-slate-600">
              {signedOut
                ? 'Organisation and institution pages are open to everyone on IIHub. Sign in or create an account to see this one.'
                : error.status === 404
                  ? 'This page does not exist, or it is not available right now.'
                  : displayMessage(error)}
            </p>
            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:justify-center">
              {signedOut ? (
                <>
                  <Link href="/login" className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
                    Log in
                  </Link>
                  <Link href="/signup" className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                    Create an account
                  </Link>
                </>
              ) : (
                <Link href="/" className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
                  Back to home
                </Link>
              )}
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (!page) return <OrgPageSkeleton />;

  return (
    <div>
      <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
        <BackButton fallback="/feed" />
      </div>
      <OrgPage
      page={page}
      banner={
        page.canManage ? (
          <p
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 px-5 py-3 text-sm text-indigo-900"
          >
            <span>This is how everyone on IIHub sees your page.</span>
            <Link href="/org/landing" className="font-semibold text-indigo-700 hover:underline">
              Open your dashboard
            </Link>
          </p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm text-slate-700">
            <span>
              {page.kind === 'organization'
                ? `Follow ${page.name} to get its new posts in your notifications.`
                : `Contact ${page.name} through messages.`}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {page.kind === 'organization' ? <FollowButton orgId={page.id} /> : null}
              <MessageButton href="/messages" name={page.name} iconOnly />
            </div>
          </div>
        ) : (
          // Institutions are not followed: a person asks to be confirmed instead.
          <JoinInstitutionBar slug={page.slug} name={page.name} />
        )
      }
    />
    </div>
  );
}
