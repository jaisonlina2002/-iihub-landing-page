/**
 * The live "member card" on the left of the profile setup page. A white card
 * like the prototype's profile panel: a gradient cover with the photo on it,
 * then the details in dark text, and a strength panel at the bottom. It fills
 * in as the person types.
 */

import type { PreviewEntry } from '@/lib/profile/entries';

export interface ProfilePreviewProps {
  initials: string;
  photoUrl: string | null;
  username: string;
  location: string;
  about: string;
  personas: string[];
  /** One short line per entry, for example "B.Tech · Anna University". */
  education: PreviewEntry[];
  experience: PreviewEntry[];
  skills: string[];
  /** Language names only. */
  languages: string[];
  hasLinkedin: boolean;
  hasPortfolio: boolean;
  /** One entry per completeness item, in the order shown to the person. */
  checklist: { label: string; done: boolean }[];
}

const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Words for how far along the profile is. */
function strengthLabel(percent: number): string {
  if (percent === 100) return 'All set';
  if (percent >= 60) return 'Looking strong';
  if (percent >= 25) return 'Taking shape';
  return 'Just getting started';
}

const SECTION_LABEL = 'tabular-nums text-[11px] font-bold uppercase tracking-widest text-indigo-600';

const PLACEHOLDER =
  'rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs text-slate-500';

/** How many entries the preview lists before it says "+N more". */
const PREVIEW_ENTRIES = 3;

/**
 * Education or work in the preview: each entry is its title with the years on
 * the right, and the institution or company in smaller type underneath.
 */
function EntryList({
  label,
  items,
  placeholder,
}: {
  label: string;
  items: PreviewEntry[];
  placeholder: string;
}) {
  const shown = items.slice(0, PREVIEW_ENTRIES);
  const hidden = items.length - shown.length;
  return (
    <section>
      <p className={SECTION_LABEL}>{label}</p>
      {items.length > 0 ? (
        <ul className="mt-1.5 space-y-2.5">
          {shown.map((item, index) => (
            <li key={index} className="min-w-0">
              <p className="flex items-baseline justify-between gap-3 text-sm font-semibold text-[#0F172A]">
                <span className="min-w-0 truncate">{item.title}</span>
                {item.years ? (
                  <span className="shrink-0 tabular-nums text-[11px] font-bold tabular-nums text-slate-500">
                    {item.years}
                  </span>
                ) : null}
              </p>
              {item.org ? (
                <p className="mt-0.5 truncate text-[11px] leading-4 text-slate-500">{item.org}</p>
              ) : null}
            </li>
          ))}
          {hidden > 0 ? (
            <li className="text-[11px] font-semibold text-slate-500">+{hidden} more</li>
          ) : null}
        </ul>
      ) : (
        <p className="mt-1.5">
          <span className={PLACEHOLDER}>{placeholder}</span>
        </p>
      )}
    </section>
  );
}

export default function ProfilePreview({
  initials,
  photoUrl,
  username,
  location,
  about,
  personas,
  education,
  experience,
  skills,
  languages,
  hasLinkedin,
  hasPortfolio,
  checklist,
}: ProfilePreviewProps) {
  const done = checklist.filter((item) => item.done).length;
  const percent = Math.round((done / checklist.length) * 100);
  const complete = done === checklist.length;

  return (
    <aside
      aria-label="Profile preview"
      className="relative hidden min-h-0 flex-col overflow-hidden rounded-3xl bg-white shadow-[0_30px_70px_-30px_rgba(15,23,42,0.35)] ring-1 ring-slate-200 lg:flex"
    >
      <style>{`
        @keyframes pp-pop { 0% { transform: scale(0.6); opacity: 0; } 70% { transform: scale(1.12); } 100% { transform: scale(1); opacity: 1; } }
        .pp-pop { animation: pp-pop 0.45s cubic-bezier(.3,1.4,.5,1) both; }
        @media (prefers-reduced-motion: reduce) { .pp-pop { animation: none; } }
      `}</style>

      {/* ------------------------------------------------ cover */}
      <div className="relative h-24 shrink-0 bg-gradient-to-r from-indigo-500 via-[#0D9488] to-emerald-500">
        <div className="flex items-center justify-between p-4">
          <span className="flex items-center gap-2 rounded-full bg-white/90 py-1 pl-1.5 pr-3 text-[11px] font-bold uppercase tracking-[0.14em] text-[#0F172A]">
            <span className="flex items-center rounded-md bg-[#0F172A] px-1.5 py-0.5 text-[10px] font-black">
              <span className="text-[#FF9933]">I</span>
              <span className="text-white">2</span>
              <span className="text-[#34c46a]">H</span>
            </span>
            Member card
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              complete ? 'bg-emerald-950 text-emerald-100' : 'bg-white/90 text-[#0F172A]'
            }`}
          >
            {complete ? 'Profile complete' : 'New member'}
          </span>
        </div>

        <span className="absolute -bottom-8 left-5 inline-flex">
          <span
            role="img"
            aria-label="Profile picture"
            className="flex h-[4.5rem] w-[4.5rem] items-center justify-center overflow-hidden rounded-full border-2 border-white bg-gradient-to-br from-indigo-400 to-indigo-600 text-2xl font-bold text-white shadow-md"
          >
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              initials
            )}
          </span>
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col px-5 pb-5 pt-10">
        {/* ------------------------------------------------ identity */}
        <div className="shrink-0">
          <p className="truncate font-heading text-lg font-black leading-tight tracking-tight text-[#0F172A]">
            {username ? `@${username}` : <span className="text-slate-500">@your.username</span>}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
            <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-slate-400" fill="currentColor" aria-hidden="true">
              <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
            </svg>
            <span className="truncate">
              {location || <span className="text-slate-500">Add your location</span>}
            </span>
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true">
              <path fillRule="evenodd" clipRule="evenodd" d="M10 1.5 3 4.2v4.6c0 4.2 2.9 7.9 7 9.2 4.1-1.3 7-5 7-9.2V4.2l-7-2.7zm3.3 6.2a.75.75 0 0 1 0 1.06l-3.5 3.5a.75.75 0 0 1-1.06 0L7 10.5a.75.75 0 1 1 1.06-1.06l1.2 1.2 2.97-2.94a.75.75 0 0 1 1.07 0z" />
            </svg>
            Email verified
          </p>
        </div>

        {/* ------------------------------------------------ details */}
        <div className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 [scrollbar-width:none]">
          <section className="rounded-xl border border-slate-100 bg-slate-50 p-3">
            <p className={SECTION_LABEL}>About me</p>
            {about ? (
              <p className="mt-1.5 line-clamp-4 text-[13px] leading-relaxed text-slate-600">{about}</p>
            ) : (
              /* a skeleton, so an empty card still looks designed */
              <div className="mt-2.5 space-y-2" aria-label="Your introduction will appear here">
                <span className="block h-2 w-full rounded-full bg-slate-200" />
                <span className="block h-2 w-5/6 rounded-full bg-slate-200" />
                <span className="block h-2 w-2/3 rounded-full bg-slate-200" />
              </div>
            )}
          </section>

          <section>
            <p className={SECTION_LABEL}>I am a</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {personas.length > 0 ? (
                personas.map((persona) => (
                  <span
                    key={persona}
                    className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700"
                  >
                    {persona}
                  </span>
                ))
              ) : (
                <span className={PLACEHOLDER}>Pick your personas</span>
              )}
            </div>
          </section>

          <EntryList label="Education" items={education} placeholder="Add your education" />
          <EntryList label="Work" items={experience} placeholder="Add your work experience" />

          <section>
            <p className={SECTION_LABEL}>Skills</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {skills.length > 0 ? (
                <>
                  {skills.slice(0, 5).map((skill) => (
                    <span
                      key={skill}
                      className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700"
                    >
                      {skill}
                    </span>
                  ))}
                  {skills.length > 5 ? (
                    <span className="px-1 py-1 text-xs font-medium text-slate-500">
                      +{skills.length - 5} more
                    </span>
                  ) : null}
                </>
              ) : (
                <span className={PLACEHOLDER}>Add your skills</span>
              )}
            </div>
          </section>

          {languages.length > 0 ? (
            <section>
              <p className={SECTION_LABEL}>Languages</p>
              <p className="mt-1 text-sm font-medium text-slate-700">
                {languages.slice(0, 3).join(', ')}
                {languages.length > 3 ? ` +${languages.length - 3}` : ''}
              </p>
            </section>
          ) : null}

          {hasLinkedin || hasPortfolio ? (
            <section>
              <p className={SECTION_LABEL}>Links</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {hasLinkedin ? (
                  <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                    LinkedIn
                  </span>
                ) : null}
                {hasPortfolio ? (
                  <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700">
                    Portfolio
                  </span>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>

        {/* ------------------------------------------------ strength */}
        <div className="mt-4 shrink-0 rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center gap-3.5">
            <svg
              viewBox="0 0 64 64"
              className={`h-14 w-14 shrink-0 ${complete ? 'pp-pop drop-shadow-[0_0_8px_rgba(16,185,129,0.5)]' : ''}`}
              role="img"
              aria-label={`Profile ${percent}% complete`}
            >
              <circle cx="32" cy="32" r={RING_RADIUS} fill="none" stroke="#e2e8f0" strokeWidth="7" />
              <circle
                cx="32"
                cy="32"
                r={RING_RADIUS}
                fill="none"
                stroke={complete ? '#10b981' : 'url(#pp-grad)'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE * (1 - percent / 100)}
                transform="rotate(-90 32 32)"
                style={{ transition: 'stroke-dashoffset 0.5s ease' }}
              />
              <text x="32" y="36" textAnchor="middle" className="fill-[#0F172A] text-[14px] font-bold">
                {percent}%
              </text>
              <defs>
                <linearGradient id="pp-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#FFB866" />
                  <stop offset="1" stopColor="#FF9933" />
                </linearGradient>
              </defs>
            </svg>

            <div className="min-w-0">
              <p className="text-sm font-bold text-[#0F172A]">{strengthLabel(percent)}</p>
              <p className="text-xs text-slate-500">
                {done} of {checklist.length} sections done
              </p>
            </div>
          </div>

          {/* the sections as pills: lit when done */}
          <ul className="mt-3 flex flex-wrap gap-1.5 [@media(max-height:780px)]:hidden">
            {checklist.map((item) => (
              <li
                key={item.label}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  item.done
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : 'bg-white text-slate-500 ring-1 ring-slate-200'
                }`}
              >
                {item.done ? (
                  <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="currentColor" aria-hidden="true">
                    <path d="M8.2 13.4 4.8 10l1.2-1.2 2.2 2.2 5.8-5.8L15.2 6.4l-7 7z" />
                  </svg>
                ) : (
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300" />
                )}
                {item.label}
                <span className="sr-only">{item.done ? '(done)' : '(to do)'}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
