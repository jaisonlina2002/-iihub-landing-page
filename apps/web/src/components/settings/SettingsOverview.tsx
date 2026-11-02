"use client";

import { ArrowUpRight, BadgeCheck, Coins, Eye, EyeOff, Globe, Lock, Mail, Pencil, ShieldCheck, SlidersHorizontal, Smartphone, UserRound, Wallet, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import Avatar from "@/components/app/Avatar";
import { editProfileSection, openProfilePanel } from "@/components/app/profileEvents";
import { profileSteps } from "@/components/app/useMe";
import type { AccountDetails } from "@/lib/api/account";
import type { ProfileSetupData } from "@/lib/api/profileSetup";
import { coverStyle } from "@/lib/profile/cover";
import type { PrivacyValues } from "@/lib/profile/privacy";

/**
 * The top of the Settings page: the account banner (cover, photo, name, handle
 * and roles), then four tiles that answer "is my account in good shape?" at a
 * glance. The tiles are built from icons and one big number each, with almost
 * no words; each links to the card further down where the thing is changed.
 * Everything shown is read from the real account; nothing is invented.
 */

const VISIBILITY_ICON: Record<string, LucideIcon> = { Public: Globe, Private: Lock, Custom: SlidersHorizontal };

/** One at-a-glance tile: an icon chip and a short title, one big value, and a small visual underneath. */
function Tile({
  href,
  title,
  Icon,
  chip,
  value,
  children,
}: {
  href: string;
  title: string;
  Icon: LucideIcon;
  /** Tailwind classes for the icon chip. */
  chip: string;
  value: ReactNode;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      className="group flex flex-col gap-3.5 rounded-2xl border border-[#e1e8fb] bg-white p-4 shadow-[0_1px_2px_rgba(30,27,75,0.05)] transition-all hover:-translate-y-0.5 hover:border-[#c3c0ff] hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
    >
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className={`flex h-9 w-9 items-center justify-center rounded-xl ${chip}`}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>
        <span className="flex-1 text-[13px] font-bold text-[#565e74]">{title}</span>
        <ArrowUpRight className="h-4 w-4 text-[#c3c9dc] transition-colors group-hover:text-[#3525cd]" strokeWidth={2} aria-hidden="true" />
      </div>
      <p className="font-heading text-[30px] font-bold leading-none text-[#0b1c30]">{value}</p>
      <div className="min-h-[24px]">{children}</div>
    </a>
  );
}

/** A small round icon that is green when the thing is done and grey when it is not. */
function Dot({ done, label, Icon }: { done: boolean; label: string; Icon: LucideIcon }) {
  return (
    <li
      title={`${label}: ${done ? "done" : "not done"}`}
      className={`flex h-6 w-6 items-center justify-center rounded-full ${done ? "bg-[#e3f5e6] text-[#128807]" : "bg-[#f1f3f9] text-[#aab2c5]"}`}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
      <span className="sr-only">{label} ({done ? "done" : "not done"})</span>
    </li>
  );
}

export default function SettingsOverview({
  me,
  details,
  privacy,
  balance,
}: {
  me: ProfileSetupData | null;
  details: AccountDetails | null;
  privacy: PrivacyValues;
  balance: number | null;
}) {
  const name = details?.fullName || (me?.username ? `@${me.username}` : "Your account");
  const steps = me ? profileSteps(me) : [];
  const done = steps.filter((s) => s.done).length;
  const percent = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const VisIcon = VISIBILITY_ICON[privacy.visibility] ?? Globe;

  const checks = [
    { done: Boolean(details?.emailVerified), label: "Email verified", Icon: Mail },
    { done: Boolean(details?.phone && details.phoneVerified), label: "Mobile verified", Icon: Smartphone },
    { done: privacy.hideContactInfo, label: "Contact details hidden", Icon: EyeOff },
  ];
  const checksDone = checks.filter((c) => c.done).length;
  const personas = me?.personas ?? [];

  return (
    <div className="space-y-4">
      {/* The account banner: the cover, the photo and who you are, as other members see it */}
      <section aria-label="Your account" className="overflow-hidden rounded-3xl border border-[#dde5fa] bg-white shadow-card">
        <div className="aspect-[4/1] w-full" style={coverStyle(me?.coverUrl)} aria-hidden="true" />
        <div className="flex flex-wrap items-end justify-between gap-4 px-5 pb-5 sm:px-7">
          <div className="-mt-9 flex min-w-0 items-end gap-4">
            <Avatar src={me?.avatarUrl} name={me?.username} size={76} className="ring-4 ring-white shadow-md" />
            <div className="min-w-0 pb-1 pt-10">
              <p className="flex items-center gap-1.5 font-heading text-2xl font-bold leading-tight text-[#0b1c30]">
                <span className="truncate">{name}</span>
                {details?.emailVerified ? <BadgeCheck className="h-5 w-5 shrink-0 text-[#128807]" strokeWidth={2} aria-label="Verified" /> : null}
              </p>
              <p className="text-[14px] text-[#565e74]">
                {[me?.username ? `@${me.username}` : "", me?.location].filter(Boolean).join(" · ") || "Add your location in your profile"}
              </p>
              {personas.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {personas.slice(0, 4).map((persona, i) => (
                    <span key={persona} className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${i === 0 ? "bg-[#e5eeff] text-[#3525cd]" : "bg-[#dae2fd] text-[#5c647a]"}`}>
                      {persona}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pb-1">
            <button
              type="button"
              onClick={() => editProfileSection("about")}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-[#3525cd] px-4 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#2b1ea8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" /> Edit profile
            </button>
            <button
              type="button"
              onClick={openProfilePanel}
              className="inline-flex min-h-[40px] cursor-pointer items-center rounded-xl bg-white px-4 text-sm font-bold text-[#3525cd] ring-1 ring-[#dde5fa] transition-colors hover:bg-[#f6f8ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]"
            >
              View profile
            </button>
          </div>
        </div>
      </section>

      {/* At a glance: four tiles, each an icon, one number and a small visual */}
      <div aria-label="At a glance" className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        <Tile href="#your-profile" title="Profile" Icon={UserRound} chip="bg-[#eceaff] text-[#3525cd]" value={`${percent}%`}>
          <div className="flex items-center gap-2.5">
            <div
              role="progressbar"
              aria-label="Profile strength"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 flex-1 overflow-hidden rounded-full bg-[#e8ecf8]"
            >
              <div className={`h-full rounded-full transition-all duration-700 ${percent === 100 ? "bg-[#128807]" : "bg-[#4f46e5]"}`} style={{ width: `${percent}%` }} />
            </div>
            <span className="text-[12px] font-bold text-[#7a859b]">{done}/{steps.length || 9}</span>
          </div>
        </Tile>

        <Tile href="#privacy-visibility" title="Privacy" Icon={VisIcon} chip="bg-[#fff0dc] text-[#b45f06]" value={privacy.visibility}>
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#565e74]">
            {privacy.hideContactInfo ? <EyeOff className="h-4 w-4 text-[#128807]" strokeWidth={2} aria-hidden="true" /> : <Eye className="h-4 w-4 text-[#b45f06]" strokeWidth={2} aria-hidden="true" />}
            {privacy.hideContactInfo ? "Contact hidden" : "Contact shown"}
          </p>
        </Tile>

        <Tile href="#password-security" title="Security" Icon={ShieldCheck} chip="bg-[#e3f5e6] text-[#128807]" value={`${checksDone}/${checks.length}`}>
          <ul aria-label={`${checksDone} of ${checks.length} security checks done`} className="flex items-center gap-1.5">
            {checks.map((c) => (
              <Dot key={c.label} {...c} />
            ))}
          </ul>
        </Tile>

        <Tile href="/wallet" title="Credits" Icon={Coins} chip="bg-[#fff0dc] text-[#e8851a]" value={balance === null ? "—" : balance}>
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#565e74]">
            <Wallet className="h-4 w-4 text-[#8a93ab]" strokeWidth={2} aria-hidden="true" /> Wallet
          </p>
        </Tile>
      </div>
    </div>
  );
}
