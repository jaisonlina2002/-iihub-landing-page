"use client";

import { ArrowUpRight, BadgeCheck, Eye, EyeOff, Globe, Lock, MapPin, Pencil, SlidersHorizontal, UserRound, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import Avatar from "@/shared/ui/Avatar";
import { editProfileSection, openProfilePanel } from "@/features/profile/components/profileEvents";
import { profileSteps } from "@/shared/session/useMe";
import type { AccountDetails } from "@/features/identity/api/account";
import type { ProfileSetupData } from "@/features/profile/api/profileSetup";
import { coverStyle } from "@/features/profile/cover";
import type { PrivacyValues } from "@/features/profile/privacy";

/**
 * The top of the Settings page, as one card: the cover, then the photo, name,
 * handle and roles, then a strip of two figures (profile strength and who can
 * see the profile) that link to where the thing is changed. Credits live in
 * the sidebar and security in the Password & Security card, so neither is
 * repeated here. Everything
 * shown is read from the real account; nothing is invented.
 */

const VISIBILITY_ICON: Record<string, LucideIcon> = { Public: Globe, Private: Lock, Custom: SlidersHorizontal };

/** One cell of the strip: icon and label, a big value, and one line of context. */
function Stat({
  href,
  label,
  Icon,
  tone,
  value,
  children,
}: {
  href: string;
  label: string;
  Icon: LucideIcon;
  /** Tailwind classes for the icon. */
  tone: string;
  value: ReactNode;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className="group flex flex-col gap-1.5 px-5 py-4 transition-colors hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-7"
    >
      <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em] text-[#7a859b]">
        <Icon className={`h-4 w-4 ${tone}`} strokeWidth={2.2} aria-hidden="true" />
        {label}
        <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-[#c3c9dc] transition-colors group-hover:text-primary" strokeWidth={2.2} aria-hidden="true" />
      </span>
      <span className="font-heading text-[26px] font-bold leading-none text-ink">{value}</span>
      <span className="min-h-[20px] text-[13px] font-medium text-muted">{children}</span>
    </a>
  );
}

export default function SettingsOverview({
  me,
  details,
  privacy,
}: {
  me: ProfileSetupData | null;
  details: AccountDetails | null;
  /** What is saved; `null` until it has loaded (or failed to), so nothing is guessed. */
  privacy: PrivacyValues | null;
}) {
  const name = details?.fullName || (me?.username ? `@${me.username}` : "Your account");
  const steps = me ? profileSteps(me) : [];
  const done = steps.filter((s) => s.done).length;
  const percent = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const VisIcon = privacy ? VISIBILITY_ICON[privacy.visibility] ?? Globe : Globe;
  const personas = me?.personas ?? [];

  return (
    <section aria-label="Your account" className="overflow-hidden rounded-3xl border border-line bg-white shadow-card">
      {/* The cover is shown whole and nothing sits on top of it: a picture with its own photo or text stays readable */}
      <div className="aspect-[4/1] w-full border-b border-[#e8edfb]" style={coverStyle(me?.coverUrl)} aria-hidden="true" />

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-5 sm:px-7">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar src={me?.avatarUrl} name={me?.username} size={72} className="shrink-0 ring-2 ring-[#e3e9fb]" />
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-heading text-[26px] font-bold leading-tight text-ink">
              <span className="truncate">{name}</span>
              {details?.emailVerified ? <BadgeCheck className="h-5 w-5 shrink-0 text-[#128807]" strokeWidth={2.2} aria-label="Verified" /> : null}
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[14px] text-muted">
              {me?.username ? <span className="font-semibold">@{me.username}</span> : null}
              {me?.location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-[#8a93ab]" strokeWidth={2} aria-hidden="true" />
                  {me.location}
                </span>
              ) : me ? (
                <span className="text-[#8a93ab]">Add your location in your profile</span>
              ) : null}
            </p>
            {personas.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {personas.slice(0, 4).map((persona, i) => (
                  <span key={persona} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${i === 0 ? "bg-[#eceaff] text-primary" : "bg-[#f0f3fb] text-[#5c647a]"}`}>
                    {persona}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex w-full gap-2 sm:w-auto">
          <button
            type="button"
            onClick={() => editProfileSection("all")}
            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-4 sm:min-h-[40px] sm:flex-none text-sm font-bold text-white shadow-sm transition-colors hover:bg-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" /> Edit profile
          </button>
          <button
            type="button"
            onClick={openProfilePanel}
            className="inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center rounded-xl px-4 text-sm font-bold text-primary sm:min-h-[40px] sm:flex-none transition-colors hover:bg-[#eceaff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            View profile
          </button>
        </div>
      </div>

      {/* Two figures, divided by hairlines inside the same card */}
      <div aria-label="At a glance" className="grid grid-cols-1 divide-y divide-[#e8edfb] border-t border-[#e8edfb] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <Stat href="#account-details" label="Profile" Icon={UserRound} tone="text-primary" value={`${percent}%`}>
          <span className="flex items-center gap-2.5">
            <span
              role="progressbar"
              aria-label="Profile strength"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e8ecf8]"
            >
              <span className={`block h-full rounded-full transition-all duration-700 ${percent === 100 ? "bg-[#128807]" : "bg-[#4f46e5]"}`} style={{ width: `${percent}%` }} />
            </span>
            <span className="text-[12px] font-bold text-[#7a859b]">{done}/{steps.length || 9}</span>
          </span>
        </Stat>

        <Stat href="#privacy-visibility" label="Privacy" Icon={VisIcon} tone="text-[#b45f06]" value={privacy ? privacy.visibility : "—"}>
          {privacy ? (
            <span className="flex items-center gap-1.5">
              {privacy.hideContactInfo ? <EyeOff className="h-4 w-4 text-[#128807]" strokeWidth={2} aria-hidden="true" /> : <Eye className="h-4 w-4 text-[#b45f06]" strokeWidth={2} aria-hidden="true" />}
              {privacy.hideContactInfo ? "Contact hidden" : "Contact shown"}
            </span>
          ) : (
            "Not loaded"
          )}
        </Stat>
      </div>
    </section>
  );
}
