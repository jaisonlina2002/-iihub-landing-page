/**
 * The live profile card on the left of the profile setup page: it fills in as
 * the person types, and shows how complete the profile is.
 */

export interface ProfilePreviewProps {
  initials: string;
  photoUrl: string | null;
  username: string;
  location: string;
  about: string;
  personas: string[];
  skills: string[];
  /** One entry per completeness item, in the order shown to the person. */
  checklist: { label: string; done: boolean }[];
}

const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export default function ProfilePreview({
  initials,
  photoUrl,
  username,
  location,
  about,
  personas,
  skills,
  checklist,
}: ProfilePreviewProps) {
  const done = checklist.filter((item) => item.done).length;
  const percent = Math.round((done / checklist.length) * 100);
  const missing = checklist.filter((item) => !item.done).slice(0, 3);

  return (
    <aside
      aria-label="Profile preview"
      className="hidden min-h-0 flex-col overflow-hidden rounded-3xl bg-white shadow-[0_30px_70px_-25px_rgba(16,42,99,0.45)] ring-1 ring-slate-900/5 lg:flex"
    >
      {/* banner + avatar */}
      <div className="relative h-20 shrink-0 bg-[linear-gradient(120deg,#013C88,#0b52bd_60%,#ff9933)]">
        <span
          role="img"
          aria-label="Profile picture"
          className="absolute -bottom-8 left-5 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-brand-navy to-[#0b52bd] text-lg font-bold text-white ring-4 ring-white"
        >
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            initials
          )}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-4 pt-10 [scrollbar-width:thin]">
        <p className="font-heading text-lg font-extrabold text-slate-900">
          {username ? `@${username}` : <span className="text-slate-300">@username</span>}
        </p>

        <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true">
            <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
          </svg>
          {location || <span className="text-slate-300">Your location</span>}
        </p>

        <p className="mt-3 line-clamp-3 text-sm leading-relaxed text-slate-600">
          {about || (
            <span className="text-slate-300">
              A short introduction will appear here.
            </span>
          )}
        </p>

        {personas.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {personas.map((persona) => (
              <span
                key={persona}
                className="rounded-full bg-brand-mist px-2.5 py-1 text-xs font-semibold text-brand-navy"
              >
                {persona}
              </span>
            ))}
          </div>
        ) : null}

        {skills.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {skills.slice(0, 5).map((skill) => (
              <span
                key={skill}
                className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600"
              >
                {skill}
              </span>
            ))}
            {skills.length > 5 ? (
              <span className="px-1 py-1 text-xs font-medium text-slate-400">
                +{skills.length - 5} more
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* completeness */}
      <div className="shrink-0 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" role="img" aria-label={`Profile ${percent}% complete`}>
            <circle cx="32" cy="32" r={RING_RADIUS} fill="none" stroke="#e3ebf8" strokeWidth="7" />
            <circle
              cx="32"
              cy="32"
              r={RING_RADIUS}
              fill="none"
              stroke="url(#pp-grad)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE * (1 - percent / 100)}
              transform="rotate(-90 32 32)"
              style={{ transition: 'stroke-dashoffset 0.5s ease' }}
            />
            <text x="32" y="36" textAnchor="middle" className="fill-slate-900 text-[14px] font-bold">
              {percent}%
            </text>
            <defs>
              <linearGradient id="pp-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#0b52bd" />
                <stop offset="1" stopColor="#ff9933" />
              </linearGradient>
            </defs>
          </svg>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">Profile strength</p>
            <p className="text-xs text-slate-500">
              {missing.length === 0
                ? 'Looking great. Everything is filled in.'
                : `Next: ${missing.map((item) => item.label.toLowerCase()).join(', ')}`}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
}
