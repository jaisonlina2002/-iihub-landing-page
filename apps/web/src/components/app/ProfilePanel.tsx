"use client";

import { Award, Briefcase, GraduationCap, Pencil, Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { ResumeCard, useAccountDetails } from "@/components/account/AccountSections";
import { coverStyle } from "@/lib/profile/cover";
import { previewEducation, previewExperience, type PreviewEntry } from "@/lib/profile/entries";

import ActivityLog from "./ActivityLog";
import Avatar from "./Avatar";
import ExportResumeCard from "./ExportResumeCard";
import { editProfileSection, type ProfileSection } from "./profileEvents";
import { useMe } from "./useMe";

/**
 * The cards of the prototype's "My Profile" side panel: the profile card
 * (cover, photo, name, About me), education, work experience, skills and links,
 * the resume and ledger activities. Each card has its own Edit button, which
 * opens that part in the profile editor. Used inside the slide-over
 * opened from the header and on the /profile page, so both look the same.
 */

type TimelineItem = PreviewEntry & { sortYear: number; kind: "education" | "experience" };

const startYear = (years: string) => Number(years.match(/\d{4}/)?.[0] ?? 0);

const DOT_TONES = ["bg-indigo-600", "bg-slate-400", "bg-slate-300"] as const;

/** The small pencil and "Edit" button each section carries; it opens that section's editor. */
function EditButton({ section, label }: { section: ProfileSection; label: string }) {
  return (
    <button
      type="button"
      onClick={() => editProfileSection(section)}
      aria-label={label}
      className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
    >
      <Pencil className="h-3 w-3" strokeWidth={2.2} aria-hidden="true" />
      Edit
    </button>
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
        </li>
      ))}
    </ol>
  );
}

/**
 * `isOwner` is true for the person looking at their own profile (the only place
 * this panel is used today). It is false for anyone else's profile, which has
 * no Activity section: that log is private to its owner.
 */
export default function ProfilePanel({ isOwner = true }: { isOwner?: boolean }) {
  const { me, error } = useMe();
  const details = useAccountDetails();

  // Work and study as one timeline, newest first.
  const timeline = useMemo<TimelineItem[]>(() => {
    if (!me) return [];
    return [
      ...me.experience.map((e) => ({ ...previewExperience(e), kind: "experience" as const })),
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
            <EditButton section="about" label="Edit profile details" />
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

          <div className="rounded-xl border border-slate-100 bg-slate-50 p-2.5">
            <div className="mb-1 flex items-center justify-between">
              <h4 className="tabular-nums text-[10px] font-bold uppercase text-indigo-600">About Me</h4>
              <EditButton section="about" label="Edit about me" />
            </div>
            {me?.about ? (
              <p className="whitespace-pre-line p-1.5 text-[11px] leading-relaxed text-slate-600">{me.about}</p>
            ) : (
              <p className="p-1.5 text-[11px] text-slate-500">
                Tell people who you are and what you build.{" "}
                <button type="button" onClick={() => editProfileSection("about")} className="cursor-pointer font-bold text-indigo-600 hover:underline">Add an introduction</button>
              </p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="panel-education" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 id="panel-education" className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
            <GraduationCap className="h-4 w-4 text-indigo-600" strokeWidth={2} aria-hidden="true" /> Education
          </h3>
          <EditButton section="education" label="Edit education" />
        </div>
        <EntryList items={education} empty="Add your school, college or university." section="education" cta="Add education" />
      </section>

      <section aria-labelledby="panel-experience" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 id="panel-experience" className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
            <Briefcase className="h-4 w-4 text-indigo-600" strokeWidth={2} aria-hidden="true" /> Work Experience
          </h3>
          <EditButton section="experience" label="Edit work experience" />
        </div>
        <EntryList items={experience} empty="Add your jobs, internships and projects." section="experience" cta="Add work experience" />
      </section>

      <section aria-labelledby="panel-certifications" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 id="panel-certifications" className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
            <Award className="h-4 w-4 text-indigo-600" strokeWidth={2} aria-hidden="true" /> Certifications
          </h3>
          <EditButton section="certifications" label="Edit certifications" />
        </div>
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

      <section aria-labelledby="panel-skills" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
          <h3 id="panel-skills" className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#0F172A]">
            <Sparkles className="h-4 w-4 text-indigo-600" strokeWidth={2} aria-hidden="true" /> Skills &amp; Links
          </h3>
          <EditButton section="skills" label="Edit skills and links" />
        </div>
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
          <p className="text-[11px] text-slate-500">
            Nothing here yet.{" "}
            <button type="button" onClick={() => editProfileSection("skills")} className="cursor-pointer font-bold text-indigo-600 hover:underline">Add skills</button>
          </p>
        )}
      </section>

      <ResumeCard compact />

      <ExportResumeCard me={me} fullName={details?.fullName ?? ""} />

      {isOwner ? <ActivityLog /> : null}
    </div>
  );
}
