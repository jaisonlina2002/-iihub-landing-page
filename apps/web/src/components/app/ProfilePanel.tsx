"use client";

import { Award, Briefcase, Eye, EyeOff, GraduationCap, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { ResumeCard, useAccountDetails } from "@/components/account/AccountSections";
import {
  DEFAULT_SECTION_VISIBILITY,
  readSectionVisibility,
  SECTION_VISIBILITY_EVENT,
  setSectionPublic,
  type SectionVisibility,
  type VisibilitySection,
} from "@/lib/profile/sectionVisibility";
import { coverStyle } from "@/lib/profile/cover";
import { previewEducation, previewExperience, type PreviewEntry } from "@/lib/profile/entries";
import type { ExperienceProject } from "@/lib/profile/entries";

import ActivityLog from "./ActivityLog";
import Avatar from "./Avatar";
import { editProfileSection, type ProfileSection } from "./profileEvents";
import { useMe } from "./useMe";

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

/** The single "Edit Profile" option: it opens the one combined editor for every detail. */
function EditProfileButton() {
  return (
    <button
      type="button"
      onClick={() => editProfileSection()}
      aria-label="Edit Profile"
      className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
    >
      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4" />
      </svg>
      Edit Profile
    </button>
  );
}

/** A card's own "Edit" button: it opens the combined editor straight on this section. */
function EditSectionButton({ section, label }: { section: ProfileSection; label: string }) {
  return (
    <button
      type="button"
      onClick={() => editProfileSection(section)}
      aria-label={label}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-indigo-600 hover:bg-indigo-50 hover:text-indigo-800"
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
      className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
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
    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
      <h3 id={id} className={`flex min-w-0 items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]`}>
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
function EntryList({ items, empty, section, cta }: { items: TimelineItem[]; empty: string; section: ProfileSection; cta: string }) {
  if (items.length === 0) {
    return (
      <p className="text-[11px] text-slate-500">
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
          {item.years ? <div className="tabular-nums text-[11px] font-bold text-slate-500">{item.years}</div> : null}
          <h4 className="text-xs font-bold text-[#0F172A]">{item.title}</h4>
          {item.org ? <p className="text-[10px] text-slate-500">{item.org}</p> : null}
          {item.projects && item.projects.length > 0 ? (
            <ul className="mt-1.5 space-y-1.5 border-l border-dashed border-slate-200 pl-3">
              {item.projects.map((project, p) => (
                <li key={`${project.projectName}-${p}`}>
                  <p className="text-[11px] font-bold text-slate-700">
                    {project.projectName}
                    {project.projectRole ? <span className="font-medium text-slate-500"> · {project.projectRole}</span> : null}
                  </p>
                  {project.techStack ? <p className="text-[10px] text-slate-500">{project.techStack}</p> : null}
                  {project.projectUrl || project.githubUrl ? (
                    <p className="flex gap-2 text-[10px] font-bold">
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
 * `isOwner` is true for the person looking at their own profile (the slide-over
 * from the header, the /profile page). It is false for anyone else's profile:
 * the Activity log is private to its owner, and only the sections the author
 * left public ("Show to other users: ON") are rendered at all.
 */
export default function ProfilePanel({ isOwner = true }: { isOwner?: boolean }) {
  const { me, error } = useMe();
  const details = useAccountDetails();
  const visibility = useSectionVisibility();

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
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
          {error}{" "}
          <Link href="/login" className="font-semibold underline">Log in</Link>
        </p>
      ) : null}

      <section aria-label="Profile" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="relative aspect-[4/1] w-full">
          <div aria-hidden="true" data-testid="panel-cover" className="absolute inset-0" style={coverStyle(me?.coverUrl)} />
          <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2 py-1">
            <EditProfileButton />
          </span>
          <div className="absolute -bottom-7 left-4">
            <Avatar src={me?.avatarUrl} name={username} size={64} className="border-2 border-white shadow-md" />
          </div>
        </div>
        <div className="space-y-3 px-4 pb-4 pt-9">
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-black text-[#0F172A]">{displayName}</h3>
              {details?.emailVerified ? (
                <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 text-indigo-600" fill="currentColor" role="img" aria-label="Verified">
                  <path d="M10 1.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zm3.7 6.7-4.2 4.2a.75.75 0 0 1-1.06 0L6.3 10.3a.75.75 0 1 1 1.06-1.06l1.6 1.6 3.68-3.7a.75.75 0 1 1 1.06 1.06z" />
                </svg>
              ) : null}
            </div>
            {headline ? <p className="text-[11px] font-medium text-slate-500">{headline}</p> : null}
            <p className="text-[11px] text-slate-500">
              {[username ? `@${username}` : "", me?.location].filter(Boolean).join(" · ")}
            </p>
          </div>

          {show("about") ? (
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
              <div className="mb-1 flex items-center justify-between gap-2">
                <h4 className="font-mono text-[10px] font-bold uppercase text-indigo-600">About Me</h4>
                <span className="flex shrink-0 items-center gap-1.5">
                  {isOwner ? <VisibilityPill section="about" isPublic={visibility.about} /> : null}
                  <EditSectionButton section="about" label="Edit about me" />
                </span>
              </div>
              {me?.about ? (
                <p className="whitespace-pre-line p-1.5 text-[11px] leading-relaxed text-slate-600">{me.about}</p>
              ) : (
                <p className="p-1.5 text-[11px] text-slate-500">Tell people who you are and what you build.</p>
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
          <EntryList items={education} empty="Add your school, college or university." section="education" cta="Add education" />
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
          <EntryList items={experience} empty="Add your jobs, internships and projects." section="experience" cta="Add work experience" />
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
          {me && me.certifications.length > 0 ? (
            <ul className="space-y-3">
              {me.certifications.map((c, i) => (
                <li key={`${c.name}-${i}`}>
                  <p className="text-xs font-bold text-[#0F172A]">{c.name}</p>
                  <p className="text-[11px] text-slate-500">{[c.issuer, c.year].filter(Boolean).join(" · ")}</p>
                  {/^https?:\/\//i.test(c.credentialUrl) ? (
                    <a href={c.credentialUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] font-bold text-indigo-600 hover:underline">
                      View credential
                    </a>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[11px] text-slate-500">
              Courses, licences and awards you have earned.{" "}
              <button type="button" onClick={() => editProfileSection("certifications")} className="cursor-pointer font-bold text-indigo-600 hover:underline">Add a certification</button>
            </p>
          )}
        </section>
      ) : null}

      {show("skills") ? (
        <section aria-labelledby="panel-skills" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <SectionCardHeader
            id="panel-skills"
            title="Skills & Links"
            section="skills"
            editLabel="Edit skills and links"
            isOwner={isOwner}
            visibility={visibility}
            Icon={Sparkles}
          />
          {me && (me.skills.length > 0 || me.languages.some((l) => l.name) || me.linkedin || me.portfolio) ? (
            <div className="space-y-2.5">
              {me.skills.length > 0 ? (
                <ul aria-label="Skills" className="flex flex-wrap gap-1.5">
                  {me.skills.map((skill) => (
                    <li key={skill} className="rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{skill}</li>
                  ))}
                </ul>
              ) : null}
              {me.languages.some((l) => l.name) ? (
                <p className="text-[11px] text-slate-600">
                  <span className="font-bold text-slate-700">Languages: </span>
                  {me.languages.filter((l) => l.name).map((l) => l.name).join(", ")}
                </p>
              ) : null}
              {me.linkedin || me.portfolio ? (
                <p className="flex flex-wrap gap-x-3 text-[11px] font-bold">
                  {me.linkedin ? <a href={me.linkedin} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">LinkedIn</a> : null}
                  {me.portfolio ? <a href={me.portfolio} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">Portfolio</a> : null}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">Nothing here yet.</p>
          )}
        </section>
      ) : null}

      <ResumeCard compact fullName={details?.fullName ?? ""} />

      {isOwner ? <ActivityLog /> : null}
    </div>
  );
}
