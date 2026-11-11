"use client";

import { Activity, FileText, Heart, MessageCircle, Repeat2, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { fetchActivity, relativeTime, type ActivityItem, type ActivityKind } from "@/lib/api/activity";
import { postTypeLabel } from "@/lib/posts/types";
import { SkeletonAvatar, SkeletonLine, SkeletonRegion } from '@/components/ui/Skeleton';


/**
 * "Activity" on My Profile: the person's own log of what they did on I2HUB,
 * newest first. It is private to the owner: the API returns only the signed-in
 * person's own rows, and the profile panel does not render this at all for
 * anyone else (see `isOwner` there), so another visitor never sees it or even
 * triggers the request.
 */

const SHOWN = 6;

const KIND: Record<ActivityKind, { verb: string; Icon: LucideIcon; tone: string }> = {
  published: { verb: "Published", Icon: FileText, tone: "bg-indigo-50 text-indigo-600" },
  liked: { verb: "Liked", Icon: Heart, tone: "bg-rose-50 text-rose-600" },
  reshared: { verb: "Reshared", Icon: Repeat2, tone: "bg-emerald-50 text-emerald-600" },
  commented: { verb: "Reviewed", Icon: MessageCircle, tone: "bg-amber-50 text-amber-600" },
};

export default function ActivityLog() {
  // undefined: still reading; null: could not be read.
  const [items, setItems] = useState<ActivityItem[] | null | undefined>(undefined);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchActivity(20).then((list) => !cancelled && setItems(list));
    return () => {
      cancelled = true;
    };
  }, []);

  const shown = items ? (all ? items : items.slice(0, SHOWN)) : [];

  return (
    <section aria-labelledby="panel-activity" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <h3 id="panel-activity" className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
          <Activity className="h-4 w-4 text-indigo-600" strokeWidth={2} aria-hidden="true" /> Activity
        </h3>
        <span className="text-[10px] font-semibold text-slate-400">Only you can see this</span>
      </div>

      {items === undefined ? (
        <SkeletonRegion label="Loading your activity…" testId="activity-skeleton">
          <ul className="space-y-2">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-2">
                <SkeletonAvatar size={24} />
                <div className="flex-1 space-y-1">
                  <SkeletonLine className="h-2.5 w-3/4" />
                  <SkeletonLine soft className="h-2 w-1/3" />
                </div>
              </li>
            ))}
          </ul>
        </SkeletonRegion>
      ) : items === null ? (
        <p role="alert" className="text-[11px] text-rose-600">Your activity could not be loaded.</p>
      ) : items.length === 0 ? (
        <p className="text-[11px] text-slate-500">Nothing yet. Posts you publish and posts you react to will show up here.</p>
      ) : (
        <>
          <ul className="space-y-2.5">
            {shown.map((item) => {
              const kind = KIND[item.kind];
              return (
                <li key={`${item.kind}-${item.postId}-${item.at}`} className="flex items-start gap-2.5">
                  <span aria-hidden="true" className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${kind.tone}`}>
                    <kind.Icon className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] leading-snug text-slate-700">
                      {kind.verb}{" "}
                      <Link href={`/post/${item.postId}`} className="font-semibold text-[#0F172A] hover:text-indigo-700 hover:underline">
                        {item.title?.trim() || postTypeLabel(item.postType)}
                      </Link>
                    </p>
                    <p className="text-[10px] text-slate-400">{relativeTime(item.at)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          {items.length > SHOWN ? (
            <button type="button" onClick={() => setAll((v) => !v)} className="cursor-pointer text-[11px] font-bold text-indigo-600 hover:underline">
              {all ? "Show less" : `Show all ${items.length}`}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
