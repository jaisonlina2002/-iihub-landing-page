"use client";

import Link from "next/link";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import FeedList from "@/components/app/FeedList";
import { profileSteps, useMe } from "@/components/app/useMe";

/**
 * Home: the feed, with a profile summary on the left and the next profile
 * steps on the right. Three columns on desktop, one on a phone.
 */

export default function HomePage() {
  const { me, error } = useMe();

  const steps = me ? profileSteps(me) : [];
  const percent = steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0;
  const todo = steps.filter((s) => !s.done);
  const name = me?.username ?? "";

  return (
    <AppShell>
      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[14.5rem_minmax(0,1fr)_17rem]">
        <aside aria-label="Your profile" className="lg:sticky lg:top-[84px] lg:self-start">
          <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="h-14 bg-slate-800" aria-hidden="true" />
            <div className="-mt-8 px-4 pb-4">
              <Avatar src={me?.avatarUrl} name={name} size={64} className="ring-2 ring-white" />
              <p className="mt-2 truncate text-base font-semibold text-slate-900">{name ? `@${name}` : "Your profile"}</p>
              <p className="truncate text-xs text-slate-500">{me?.location || "Add your location"}</p>
              <div className="mt-4 border-t border-slate-200 pt-3">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Profile strength</span>
                  <span className="font-semibold text-slate-900">{me ? `${percent}%` : "…"}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Profile strength" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full rounded-full bg-emerald-600 transition-all duration-700" style={{ width: `${percent}%` }} />
                </div>
              </div>
            </div>
            <Link href="/account" className="block border-t border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Privacy settings
            </Link>
          </div>
        </aside>

        <div className="min-w-0 space-y-3">
          {error ? (
            <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}{" "}
              <Link href="/login" className="font-semibold underline">Log in</Link>
            </p>
          ) : null}

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-3">
              <Avatar src={me?.avatarUrl} name={name} size={48} />
              <Link href="/create" className="flex min-h-[48px] flex-1 items-center rounded-full border border-slate-400 px-5 text-sm font-semibold text-slate-500 transition hover:bg-slate-100">
                Start a post
              </Link>
            </div>
          </div>

          <FeedList name={name} avatarUrl={me?.avatarUrl} />
        </div>

        <aside aria-label="Next steps" className="lg:sticky lg:top-[84px] lg:self-start">
          {me && todo.length > 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-900">Finish your profile</h2>
              <ul className="mt-3 space-y-2">
                {todo.slice(0, 5).map((s) => (
                  <li key={s.label}>
                    <Link href="/profile-setup" className="flex items-center gap-2 text-sm text-slate-700 hover:text-indigo-700">
                      <span aria-hidden="true" className="flex h-5 w-5 items-center justify-center rounded-full border border-slate-400 text-xs">+</span>
                      Add your {s.label.toLowerCase()}
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href="/profile-setup" className="mt-4 inline-flex text-sm font-semibold text-indigo-700 hover:underline">
                Continue profile setup
              </Link>
            </div>
          ) : null}
        </aside>
      </div>
    </AppShell>
  );
}
