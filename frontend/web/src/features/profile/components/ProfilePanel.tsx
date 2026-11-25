"use client";

import { AtSign, Award, Briefcase, Camera, Code, Contact, ExternalLink, Eye, EyeOff, Globe, GraduationCap, MapPin, Play, Sparkles, Link2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { ResumeCard, useAccountDetails } from "@/features/identity/components/account/AccountSections";
import { personaMeta } from "@/features/profile/persona";
import {
  DEFAULT_SECTION_VISIBILITY,
  readSectionVisibility,
  SECTION_VISIBILITY_EVENT,
  setSectionPublic,
  type SectionVisibility,
  type VisibilitySection,
} from "@/features/profile/sectionVisibility";
import { fetchPublicCover } from "@/features/organization/api/public";
import { coverStyle } from "@/features/profile/cover";
import { previewEducation, previewExperience, type PreviewEntry } from "@/features/profile/entries";
import type { FeedCertificationEntry, FeedEducationEntry, FeedExperienceEntry } from "@/features/feed/api/feed";
import type { ExperienceProject } from "@/features/profile/entries";

import { SkeletonLine } from "@/shared/ui/Skeleton";

import ActivityLog from "./ActivityLog";
import Avatar from "../../../shared/ui/Avatar";
import CoverPicker from "./CoverPicker";
import { editProfileSection, type ProfileSection } from "./profileEvents";
import { useMe } from "../../../shared/session/useMe";

/**
 * The cards of the prototype's "My Profile" side panel: the profile card
 * (cover, photo, name, About me), education, work experience, skills and links,
 * and the Resume & Career Copilot. One "Edit Profile" button opens the combined
 * editor, and every card also carries its own "Edit" button that opens the
 * editor straight on that section.
 *
 * Each section also has a privacy switch (Settings → Profile section
 * visibility): the owner always sees every card with a Public/Hidden pill;
 * anyone else's view renders only the sections the author left public.
 * Used inside the slide-over opened from the header and on the /profile page.
 */

type TimelineItem = PreviewEntry & { sortYear: number; kind: "education" | "experience"; projects?: ExperienceProject[] };

/** Another person's profile, from the feed's embedded public block. */
export interface DrawerUser {
  /** The account id, for the public cover fetch. */
  id: string;
  name: string;
  username: string | null;
  avatarUrl?: string | null;
  bio: string | null;
  location: string | null;
  skills: string[];
  portfolioUrl: string | null;
  socialLinks: Record<string, string>;
  roles: string[];
  institution: string | null;
  verified?: boolean;
  education: FeedEducationEntry[];
  experience: FeedExperienceEntry[];
  certifications: FeedCertificationEntry[];
}

const LINK_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  github: "GitHub",
  twitter: "X",
  x: "X",
  youtube: "YouTube",
  instagram: "Instagram",
  website: "Website",
  portfolio: "Portfolio",
};

/** An icon per known link label; unknown labels fall back to Globe.
 * (This lucide version has no brand icons, so these are descriptive glyphs.) */
const LINK_ICONS: Record<string, typeof Globe> = {
  LinkedIn: Contact,
  GitHub: Code,
  X: AtSign,
  YouTube: Play,
  Instagram: Camera,
};

const QUALIFICATION_LABELS: Record<string, string> = {
  school: "School",
  higher_secondary: "Higher secondary",
  diploma: "Diploma",
  bachelor: "Bachelor's",
  master: "Master's",
  phd: "PhD",
};

/** A read-only box for other people's profiles: the same card chrome as the
 * owner's section, no visibility pills, no Edit — others can't change a thing. */
function OtherSection({ id, title, Icon, children }: { id: string; title: string; Icon: typeof GraduationCap; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 id={id} className="flex items-center gap-1.5 border-b border-slate-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
        <Icon className="h-4 w-4 shrink-0 text-indigo-600" strokeWidth={2} aria-hidden="true" /> {title}
      </h3>
      {children}
    </section>
  );
}

/** The year range line for a timeline row: newest first, "Present" when not ended. */
function rangeText(startYear: number | null, endYear: number | null): string {
  if (!startYear && !endYear) return "";
  if (!startYear) return String(endYear);
  return `${startYear} – ${endYear ?? "Present"}`;
}

/**
 * Someone else's profile in the same drawer, from the feed's embedded
 * public block. Only the cards the feed actually carries: identity,
 * About Me, Skills & Links. The Resume copilot and the Activity log are
 * the owner's private cards - the feed never carries them, here they are
 * not even attempted.
 */
function OtherProfilePanel({ user, action }: { user: DrawerUser; action?: ReactNode }) {
  const displayName = user.name || (user.username ? `@${user.username}` : "Profile");
  // The cover is too big to carry inside every feed item, so it is fetched
  // once when the drawer opens. Private profile: null, gradient stays.
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    fetchPublicCover(user.id).then((url) => {
      if (alive) setCoverUrl(url);
    });
    return () => {
      alive = false;
    };
  }, [user.id]);
  const links: { label: string; url: string }[] = [
    ...(user.portfolioUrl ? [{ label: user.socialLinks.portfolio ? "Portfolio" : "Website", url: user.portfolioUrl }] : []),
    ...Object.entries(user.socialLinks)
      .filter(([key, url]) => key !== "portfolio" && /^https?:\/\//i.test(url))
      .map(([key, url]) => ({
        label: LINK_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).toLowerCase(),
        url,
      })),
  ];

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Profile" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="relative aspect-[4/1] w-full">
          <div aria-hidden="true" className="absolute inset-0" style={coverStyle(coverUrl ?? undefined)} />
          <div className="absolute -bottom-7 left-4">
            <Avatar src={user.avatarUrl ?? undefined} name={user.username ?? user.name} size={64} className="border-2 border-white shadow-md" />
          </div>
        </div>
        <div className="space-y-3 px-4 pb-4 pt-9">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <h3 className="truncate text-sm font-black text-[#0F172A]">{displayName}</h3>
                {user.verified ? (
                  <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 text-indigo-600" fill="currentColor" role="img" aria-label="Verified">
                    <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zm3.7 6.7-4.2 4.2a.75.75 0 0 1-1.06 0L6.3 10.3a.75.75 0 1 1 1.06-1.06l1.6 1.6 3.68-3.7a.75.75 0 1 1 1.06 1.06z" />
                  </svg>
                ) : null}
              </div>
              {action ? <div className="flex min-w-0 shrink-0 flex-wrap items-center justify-end gap-1.5">{action}</div> : null}
            </div>
            {user.roles.length > 0 ? (
              <p className="flex flex-wrap gap-1.5" aria-label="Roles">
                {user.roles.slice(0, 3).map((role) => {
                  const meta = personaMeta(role);
                  return (
                    <span key={role} className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs font-bold text-primary">
                      <meta.Icon className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
                      {meta.label}
                    </span>
                  );
                })}
              </p>
            ) : user.institution ? (
              <p className="leading-4"><span className="inline-block rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs font-bold text-primary">{user.institution}</span></p>
            ) : null}
            {/* Handle and location as their own rows, so both icons share one left edge. */}
            {user.username ? (
              <p className="flex items-center gap-1.5 text-xs">
                <AtSign className="h-3 w-3 shrink-0 text-slate-400" strokeWidth={2} aria-hidden="true" />
                <span className="truncate font-semibold text-slate-600">{user.username}</span>
              </p>
            ) : null}
            {user.location ? (
              <p className="flex items-center gap-1.5 text-xs">
                <MapPin className="h-3 w-3 shrink-0 text-slate-400" strokeWidth={2} aria-hidden="true" />
                <span className="truncate text-slate-600">{user.location.replace(/\s*,\s*/, ", ")}</span>
              </p>
            ) : null}
          </div>

          <div className="overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-100">
            <div className="border-b border-slate-200/70 px-3 py-2">
              <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-600">About Me</h4>
            </div>
            {user.bio ? (
              <p className="whitespace-pre-line break-words px-3 py-2 text-xs leading-relaxed text-slate-600">{user.bio}</p>
            ) : (
              <p className="px-3 py-2 text-xs text-slate-500">No about text shared yet.</p>
            )}
          </div>
        </div>
      </section>

      {user.skills.length > 0 ? (
        <OtherSection id="other-panel-skills" title="Skills" Icon={Sparkles}>
          <ul aria-label="Skills" className="flex flex-wrap gap-1.5">
            {user.skills.map((skill) => (
              <li key={skill} className="rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-xs font-semibold text-primary">{skill}</li>
            ))}
          </ul>
        </OtherSection>
      ) : null}

      {links.length > 0 ? (
        <OtherSection id="other-panel-links" title="Links" Icon={Link2}>
          <ul aria-label="Links" className="flex flex-wrap gap-2">
            {links.map((link) => {
              const MetaIcon = LINK_ICONS[link.label] ?? Globe;
              return (
                <li key={link.url}>
                  <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-[12px] font-bold text-indigo-700 transition-colors hover:border-indigo-200 hover:bg-[#EEF2FF] hover:text-primary">
                    <MetaIcon className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                    {link.label}
                    <ExternalLink className="h-3 w-3 text-slate-400" strokeWidth={2} aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        </OtherSection>
      ) : null}

      {user.education.length > 0 ? (
        <OtherSection id="other-panel-education" title="Education" Icon={GraduationCap}>
          <ol className="relative space-y-4 border-l border-slate-200 pl-4">
            {[...user.education]
              .sort((a, b) => (b.startYear ?? 0) - (a.startYear ?? 0))
              .map((e, i) => (
                <li key={`${e.institutionName}-${i}`} className="relative">
                  <span aria-hidden="true" className={`absolute -left-[20.5px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white ${DOT_TONES[Math.min(i, 2)]}`} />
                  {rangeText(e.startYear, e.endYear) ? <div className="tabular-nums text-xs font-bold text-slate-500">{rangeText(e.startYear, e.endYear)}</div> : null}
                  <h4 className="text-xs font-bold text-[#0F172A]">{e.institutionName}</h4>
                  <p className="text-xs text-slate-500">
                    {[QUALIFICATION_LABELS[e.qualificationLevel] ?? e.qualificationLevel, e.degreeField, e.grade].filter(Boolean).join(" · ")}
                  </p>
                </li>
              ))}
          </ol>
        </OtherSection>
      ) : null}

      {user.experience.length > 0 ? (
        <OtherSection id="other-panel-experience" title="Experience" Icon={Briefcase}>
          <ol className="relative space-y-4 border-l border-slate-200 pl-4">
            {[...user.experience]
              .sort((a, b) => (b.startYear ?? 0) - (a.startYear ?? 0))
              .map((e, i) => (
                <li key={`${e.organisationName}-${i}`} className="relative">
                  <span aria-hidden="true" className={`absolute -left-[20.5px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white ${DOT_TONES[Math.min(i, 2)]}`} />
                  {rangeText(e.startYear, e.endYear) ? <div className="tabular-nums text-xs font-bold text-slate-500">{rangeText(e.startYear, e.endYear)}</div> : null}
                  <h4 className="text-xs font-bold text-[#0F172A]">{e.title}</h4>
                  <p className="text-xs text-slate-500">{e.organisationName}</p>
                </li>
              ))}
          </ol>
        </OtherSection>
      ) : null}

      {user.certifications.length > 0 ? (
        <OtherSection id="other-panel-certifications" title="Certifications" Icon={Award}>
          <ul className="space-y-3">
            {user.certifications.map((c, i) => (
              <li key={`${c.name}-${i}`}>
                <p className="text-xs font-bold text-[#0F172A]">{c.name}</p>
                <p className="text-xs text-slate-500">{[c.issuer, c.year].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </OtherSection>
      ) : null}
    </div>
  );
}

const startYear = (years: string) => Number(years.match(/\d{4}/)?.[0] ?? 0);

const DOT_TONES = ["bg-indigo-600", "bg-slate-400", "bg-slate-300"] as const;

/** The section-visibility switches, re-read whenever one flips. */
function useSectionVisibility(): SectionVisibility {
  const [state, setState] = useState<SectionVisibility>(DEFAULT_SECTION_VISIBILITY);
  useEffect(() => {
    const sync = () => setState(readSectionVisibility());
    sync();
    window.addEventListener(SECTION_VISIBILITY_EVENT, sync);
    // Another tab flipping the same switches.
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SECTION_VISIBILITY_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return state;
}

/** A card's own "Edit" button: it opens the combined editor straight on this section. */
function EditSectionButton({ section, label }: { section: ProfileSection; label: string }) {
  return (
    <button
      type="button"
      onClick={() => editProfileSection(section)}
      aria-label={label}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50 hover:text-indigo-800"
    >
      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />
      </svg>
      Edit
    </button>
  );
}

/** The owner's per-card privacy control: a real switch, synced with Settings. */
function VisibilityPill({ section, isPublic }: { section: VisibilitySection; isPublic: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isPublic}
      aria-label={`Show this section to other users`}
      title={isPublic ? "Shown to other users — click to hide" : "Hidden from other users — click to show"}
      onClick={() => setSectionPublic(section, !isPublic)}
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
        isPublic ? "bg-emerald-50 text-[#128807] hover:bg-emerald-100" : "bg-rose-50 text-[#93000a] hover:bg-rose-100"
      }`}
    >
      {isPublic ? (
        <Eye className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
      ) : (
        <EyeOff className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
      )}
      {isPublic ? "Public" : "Hidden"}
    </button>
  );
}

/** A section card's heading row: title, the owner's privacy pill, and the card's Edit. */
function SectionCardHeader({
  id,
  title,
  section,
  editLabel,
  isOwner,
  visibility,
  Icon,
}: {
  id: string;
  title: string;
  section: ProfileSection & VisibilitySection;
  editLabel: string;
  isOwner: boolean;
  visibility: SectionVisibility;
  Icon: typeof GraduationCap;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-slate-100 pb-2">
      <h3 id={id} className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
        <Icon className="h-4 w-4 shrink-0 text-indigo-600" strokeWidth={2} aria-hidden="true" /> {title}
      </h3>
      <span className="flex shrink-0 items-center gap-1.5">
        {isOwner ? <VisibilityPill section={section} isPublic={visibility[section]} /> : null}
        <EditSectionButton section={section} label={editLabel} />
      </span>
    </div>
  );
}

/** One list of entries (education or work), newest first, with an add link when empty. */
function EntryList({ items, empty, section, cta, loading }: { items: TimelineItem[]; empty: string; section: ProfileSection; cta: string; loading?: boolean }) {
  if (loading) {
    return (
      <div className="space-y-2">
        <SkeletonLine className="h-3 w-2/5" soft />
        <SkeletonLine className="h-3 w-1/4" soft />
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <p className="text-xs text-slate-500">
        {empty}{" "}
        <button type="button" onClick={() => editProfileSection(section)} className="cursor-pointer font-bold text-indigo-600 hover:underline">{cta}</button>
      </p>
    );
  }
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-4">
      {items.map((item, i) => (
        <li key={`${item.title}-${item.org}-${i}`} className="relative">
          <span aria-hidden="true" className={`absolute -left-[20.5px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white ${DOT_TONES[Math.min(i, 2)]}`} />
          {item.years ? <div className="tabular-nums text-xs font-bold text-slate-500">{item.years}</div> : null}
          <h4 className="text-xs font-bold text-[#0F172A]">{item.title}</h4>
          {item.org ? <p className="text-xs text-slate-500">{item.org}</p> : null}
          {item.projects && item.projects.length > 0 ? (
            <ul className="mt-1.5 space-y-1.5 border-l border-dashed border-slate-200 pl-3">
              {item.projects.map((project, p) => (
                <li key={`${project.projectName}-${p}`}>
                  <p className="text-xs font-bold text-slate-700">
                    {project.projectName}
                    {project.projectRole ? <span className="font-medium text-slate-500"> · {project.projectRole}</span> : null}
                  </p>
                  {project.techStack ? <p className="text-xs text-slate-500">{project.techStack}</p> : null}
                  {project.projectUrl || project.githubUrl ? (
                    <p className="flex gap-2 text-xs font-bold">
                      {project.projectUrl ? <a href={project.projectUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">Project</a> : null}
                      {project.githubUrl ? <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">GitHub</a> : null}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * Another person's profile if `user` is passed, the owner's own profile
 * otherwise. Each branch is its own component so hooks never run
 * conditionally inside one of them; React sees the exact same hook order
 * on every render within a branch.
 */
export default function ProfilePanel({
  isOwner = true,
  user,
  action,
}: {
  isOwner?: boolean;
  user?: DrawerUser;
  /** Another person's panel only: a small action (Connect) on the name row. */
  action?: ReactNode;
}) {
  if (user) return <OtherProfilePanel user={user} action={action} />;
  return <OwnerProfilePanel isOwner={isOwner} />;
}

/**
 * `isOwner` is true for the person looking at their own profile (the slide-over
 * from the header, the /profile page). It is false for anyone else's profile:
 * the Activity log is private to its owner, and only the sections the author
 * left public ("Show to other users: ON") are rendered at all.
 */
function OwnerProfilePanel({ isOwner }: { isOwner: boolean }) {
  const { me, error } = useMe();
  const details = useAccountDetails();
  const visibility = useSectionVisibility();

  // While the profile is still being read, the panel draws the shape of the
  // content it is about to show (a name, a handle, a line of text) instead of
  // the empty-state wording, which would read as "you have no profile yet".
  const loading = me === null && error === null;

  // Work and study as one timeline, newest first.
  const timeline = useMemo<TimelineItem[]>(() => {
    if (!me) return [];
    return [
      ...me.experience.map((e) => ({ ...previewExperience(e), kind: "experience" as const, projects: e.projects })),
      ...me.education.map((e) => ({ ...previewEducation(e), kind: "education" as const })),
    ]
      .filter((e) => e.title)
      .map((e) => ({ ...e, sortYear: startYear(e.years) }))
      .sort((a, b) => b.sortYear - a.sortYear);
  }, [me]);

  const education = useMemo<TimelineItem[]>(() => timeline.filter((e) => e.kind === "education"), [timeline]);
  const experience = useMemo<TimelineItem[]>(() => timeline.filter((e) => e.kind === "experience"), [timeline]);

  const username = me?.username ?? "";
  const displayName = details?.fullName || (username ? `@${username}` : "Your profile");
  const headline = timeline[0] ? [timeline[0].title, timeline[0].org].filter(Boolean).join(" · ") : "";

  // Another person's drawer drops the sections the author keeps hidden; the
  // owner's own panel shows everything (with the Public/Hidden pills).
  const show = (section: VisibilitySection) => isOwner || visibility[section];

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}{" "}
          <Link href="/login" className="font-semibold underline">Log in</Link>
        </p>
      ) : null}

      <section aria-label="Profile" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="relative aspect-[4/1] w-full">
          <div aria-hidden="true" data-testid="panel-cover" className="absolute inset-0" style={coverStyle(me?.coverUrl)} />
          {/* The cover's own control: change the cover picture here - the
              full profile editor stays in Settings' profile card. */}
          {me ? <CoverPicker current={me.coverUrl ?? ""} /> : null}
          <div className="absolute -bottom-7 left-4">
            <Avatar src={me?.avatarUrl} name={username} size={64} className="border-2 border-white shadow-md" />
          </div>
        </div>
        <div className="space-y-3 px-4 pb-4 pt-9">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              {loading ? (
                <SkeletonLine className="h-4 w-32" />
              ) : (
                <h3 className="truncate text-sm font-black text-[#0F172A]">{displayName}</h3>
              )}
              {details?.emailVerified ? (
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0 text-indigo-600" fill="currentColor" role="img" aria-label="Verified">
                  <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zm3.7 6.7-4.2 4.2a.75.75 0 0 1-1.06 0L6.3 10.3a.75.75 0 1 1 1.06-1.06l1.6 1.6 3.68-3.7a.75.75 0 1 1 1.06 1.06z" />
                </svg>
              ) : null}
            </div>
            {loading ? (
              <>
                <SkeletonLine className="h-5 w-24" soft />
                <SkeletonLine className="h-3 w-36" soft />
              </>
            ) : (
              <>
                {headline ? <p className="leading-4"><span className="inline-block rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs font-bold text-primary">{headline}</span></p> : null}
                {/* Handle and location as their own rows, so both icons share one left edge and the texts line up. */}
                {username ? (
                  <p className="flex items-center gap-1.5 text-xs">
                    <AtSign className="h-3 w-3 shrink-0 text-slate-400" strokeWidth={2} aria-hidden="true" />
                    <span className="truncate font-semibold text-slate-600">{username}</span>
                  </p>
                ) : null}
                {me?.location ? (
                  <p className="flex items-center gap-1.5 text-xs">
                    <MapPin className="h-3 w-3 shrink-0 text-slate-400" strokeWidth={2} aria-hidden="true" />
                    {/* A location saved without a space after the comma ("Trichy,TamilNadu") still reads cleanly. */}
                    <span className="truncate text-slate-600">{me.location.replace(/\s*,\s*/, ", ")}</span>
                  </p>
                ) : null}
              </>
            )}
            {me && me.personas.length > 0 ? (
              <p className="flex flex-wrap gap-1.5" aria-label="Roles">
                {me.personas.slice(0, 3).map((persona) => {
                  const meta = personaMeta(persona);
                  return (
                    <span key={persona} className="inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs font-bold text-primary">
                      <meta.Icon className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
                      {meta.label}
                    </span>
                  );
                })}
              </p>
            ) : null}
          </div>

          {show("about") ? (
            <div className="overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-slate-200/70 px-3 py-2">
                <h4 className="font-mono text-[11px] font-bold uppercase tracking-wider text-indigo-600">About Me</h4>
                <span className="flex shrink-0 items-center gap-1.5">
                  {isOwner ? <VisibilityPill section="about" isPublic={visibility.about} /> : null}
                  <EditSectionButton section="about" label="Edit about me" />
                </span>
              </div>
              {loading ? (
                <div className="space-y-1.5 px-3 py-2">
                  <SkeletonLine className="h-3 w-full" soft />
                  <SkeletonLine className="h-3 w-4/5" soft />
                </div>
              ) : me?.about ? (
                <p className="whitespace-pre-line break-words px-3 py-2 text-xs leading-relaxed text-slate-600">{me.about}</p>
              ) : (
                <p className="px-3 py-2 text-xs text-slate-500">Tell people who you are and what you build.</p>
              )}
            </div>
          ) : null}
        </div>
      </section>

      {show("education") ? (
        <section aria-labelledby="panel-education" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <SectionCardHeader
            id="panel-education"
            title="Education"
            section="education"
            editLabel="Edit education"
            isOwner={isOwner}
            visibility={visibility}
            Icon={GraduationCap}
          />
          <EntryList items={education} empty="Add your school, college or university." section="education" cta="Add education" loading={loading} />
        </section>
      ) : null}

      {show("experience") ? (
        <section aria-labelledby="panel-experience" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <SectionCardHeader
            id="panel-experience"
            title="Work Experience"
            section="experience"
            editLabel="Edit work experience"
            isOwner={isOwner}
            visibility={visibility}
            Icon={Briefcase}
          />
          <EntryList items={experience} empty="Add your jobs, internships and projects." section="experience" cta="Add work experience" loading={loading} />
        </section>
      ) : null}

      {show("certifications") ? (
        <section aria-labelledby="panel-certifications" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <SectionCardHeader
            id="panel-certifications"
            title="Certifications"
            section="certifications"
            editLabel="Edit certifications"
            isOwner={isOwner}
            visibility={visibility}
            Icon={Award}
          />
          {loading ? (
            <div className="space-y-2">
              <SkeletonLine className="h-3 w-2/5" soft />
              <SkeletonLine className="h-3 w-1/3" soft />
            </div>
          ) : me && me.certifications.length > 0 ? (
            <ul className="space-y-3">
              {me.certifications.map((c, i) => (
                <li key={`${c.name}-${i}`}>
                  <p className="text-xs font-bold text-[#0F172A]">{c.name}</p>
                  <p className="text-xs text-slate-500">{[c.issuer, c.year].filter(Boolean).join(" · ")}</p>
                  {/^https?:\/\//i.test(c.credentialUrl) ? (
                    <a href={c.credentialUrl} target="_blank" rel="noopener noreferrer" className="text-xs font-bold text-indigo-600 hover:underline">
                      View credential
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-slate-500">
              Courses, licences and awards you have earned.{" "}
              <button type="button" onClick={() => editProfileSection("certifications")} className="cursor-pointer font-bold text-indigo-600 hover:underline">Add a certification</button>
            </p>
          )}
        </section>
      ) : null}

      {show("skills") ? (
        <>
          <section aria-labelledby="panel-skills" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <SectionCardHeader
              id="panel-skills"
              title="Skills"
              section="skills"
              editLabel="Edit skills and links"
              isOwner={isOwner}
              visibility={visibility}
              Icon={Sparkles}
            />
            {loading ? (
              <div className="flex flex-wrap gap-1.5">
                <SkeletonLine className="h-5 w-16" soft />
                <SkeletonLine className="h-5 w-20" soft />
                <SkeletonLine className="h-5 w-14" soft />
              </div>
            ) : me && (me.skills.length > 0 || me.languages.some((l) => l.name)) ? (
              <div className="space-y-2.5">
                {me.skills.length > 0 ? (
                  <ul aria-label="Skills" className="flex flex-wrap gap-1.5">
                    {me.skills.map((skill) => (
                      <li key={skill} className="rounded-lg border border-[#C7D2FE] bg-[#EEF2FF] px-2 py-0.5 text-xs font-semibold text-primary">{skill}</li>
                    ))}
                  </ul>
                ) : null}
                {me.languages.some((l) => l.name) ? (
                  <p className="text-xs text-slate-600">
                    <span className="font-bold text-slate-700">Languages: </span>
                    {me.languages.filter((l) => l.name).map((l) => l.name).join(", ")}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Nothing here yet — <button type="button" onClick={() => editProfileSection("skills")} className="cursor-pointer font-bold text-indigo-600 hover:underline">add your skills</button>.</p>
            )}
          </section>

          <section aria-labelledby="panel-links" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {/* The one Public/Hidden switch for this step-3 section sits on
                the Skills card; this header keeps only the Edit action so the
                same control is never duplicated. */}
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h3 id="panel-links" className="flex min-w-0 items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
                <Link2 className="h-4 w-4 shrink-0 text-indigo-600" strokeWidth={2} aria-hidden="true" /> Links
              </h3>
              <EditSectionButton section="skills" label="Edit skills and links" />
            </div>
            {loading ? (
              <div className="flex flex-wrap gap-2">
                <SkeletonLine className="h-8 w-28" soft />
                <SkeletonLine className="h-8 w-24" soft />
              </div>
            ) : me && (me.linkedin || me.portfolio) ? (
              <ul className="flex flex-wrap gap-2">
                {me.linkedin ? (
                  <li>
                    <a href={me.linkedin} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-[12px] font-bold text-indigo-700 transition-colors hover:border-indigo-200 hover:bg-[#EEF2FF] hover:text-primary">
                      <Contact className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      LinkedIn
                      <ExternalLink className="h-3 w-3 text-slate-400" strokeWidth={2} aria-hidden="true" />
                    </a>
                  </li>
                ) : null}
                {me.portfolio ? (
                  <li>
                    <a href={me.portfolio} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1 text-[12px] font-bold text-indigo-700 transition-colors hover:border-indigo-200 hover:bg-[#EEF2FF] hover:text-primary">
                      <Globe className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      Website
                      <ExternalLink className="h-3 w-3 text-slate-400" strokeWidth={2} aria-hidden="true" />
                    </a>
                  </li>
                ) : null}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">Nothing here yet — <button type="button" onClick={() => editProfileSection("skills")} className="cursor-pointer font-bold text-indigo-600 hover:underline">add your portfolio or LinkedIn</button>.</p>
            )}
          </section>
        </>
      ) : null}

      <ResumeCard compact fullName={details?.fullName ?? ""} />

      {isOwner ? <ActivityLog /> : null}
    </div>
  );
}
