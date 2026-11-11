'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Award, Ban, Briefcase, ExternalLink, GraduationCap, Languages, MapPin, ShieldCheck } from 'lucide-react';

import AppShell from '@/components/app/AppShell';
import ConnectButton from '@/components/app/ConnectButton';
import MoreMenu from '@/components/app/MoreMenu';
import { getErrorMessage, isApiError } from '@/lib/api/client';
import { blockPerson, unblockPerson } from '@/lib/api/network';
import { fetchPersonProfile, type PersonProfile } from '@/lib/api/people';
import { personaMeta } from '@/lib/profile/persona';
import { initialsOf } from '@/lib/text';
import { ProfileSkeleton } from '@/components/app/PageSkeletons';

const CARD = 'rounded-2xl border border-[#c3ceec] bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]';
const BUTTON =
  'inline-flex min-h-[36px] cursor-pointer items-center justify-center rounded-full px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60';
const QUIET = `${BUTTON} border border-[#c3ceec] bg-white text-[#2b3a55] hover:bg-[#f4f7ff]`;
const DANGER = `${BUTTON} border border-red-300 bg-white text-red-700 hover:bg-red-50`;

const LEVELS: Record<string, string> = {
  school: 'School',
  higher_secondary: 'Higher secondary',
  diploma: 'Diploma',
  bachelor: "Bachelor's",
  master: "Master's",
  phd: 'PhD',
};

const years = (start: number | null, end: number | null) =>
  start || end ? `${start ?? ''}${start && end ? ' – ' : ''}${end ?? (start ? 'Present' : '')}` : null;

function Section({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${CARD} p-5`}>
      <h2 className="mb-3 flex items-center gap-2 font-heading text-base font-bold text-[#1E1B4B]">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

function Initials({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="flex h-full w-full items-center justify-center rounded-full bg-[#eef2ff] text-3xl font-bold text-[#3525cd]">
      {initialsOf(name)}
    </span>
  );
}

type LoadState = { status: 'loading' } | { status: 'ready'; profile: PersonProfile } | { status: 'missing' } | { status: 'failed'; message: string };

/** Another person's profile, as far as their settings allow. */
export default function PersonProfilePage() {
  const params = useParams<{ username: string }>();
  const username = decodeURIComponent(String(params?.username ?? ''));
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState({ status: 'ready', profile: await fetchPersonProfile(username) });
    } catch (error) {
      setState(isApiError(error) && error.status === 404 ? { status: 'missing' } : { status: 'failed', message: getErrorMessage(error) });
    }
  }, [username]);

  useEffect(() => {
    setState({ status: 'loading' });
    void load();
  }, [load]);

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setConfirmBlock(false);
      await load();
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-3xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
        {state.status === 'loading' ? <ProfileSkeleton /> : null}
        {state.status === 'missing' ? (
          <div className={`${CARD} p-8 text-center`}>
            <h1 className="font-heading text-lg font-bold text-[#1E1B4B]">This profile isn&apos;t available</h1>
            <p className="mt-2 text-sm text-slate-600">The person may have left, or the link may be wrong.</p>
            <Link href="/search" className={`${QUIET} mt-4`}>Search I2HUB</Link>
          </div>
        ) : null}
        {state.status === 'failed' ? (
          <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
            <p>{state.message}</p>
            <button
              type="button"
              onClick={() => {
                setState({ status: 'loading' });
                void load();
              }}
              className="mt-1 min-h-[36px] cursor-pointer font-semibold underline"
            >
              Try again
            </button>
          </div>
        ) : null}

        {state.status === 'ready' ? <Body profile={state.profile} confirmBlock={confirmBlock} setConfirmBlock={setConfirmBlock} busy={busy} actionError={actionError} act={act} /> : null}
      </main>
    </AppShell>
  );
}

function Body({
  profile,
  confirmBlock,
  setConfirmBlock,
  busy,
  actionError,
  act,
}: {
  profile: PersonProfile;
  confirmBlock: boolean;
  setConfirmBlock: (value: boolean) => void;
  busy: boolean;
  actionError: string | null;
  act: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const full = profile.view === 'full';
  const blockedByMe = profile.relationship.state === 'blocked';

  return (
    <>
      <article className={`${CARD}`}>
        {/* The cover clips only itself; the photo sits on a wrapper that does not clip, so the circle is never cut. */}
        <div className="relative">
          <div className="h-28 overflow-hidden rounded-t-2xl bg-gradient-to-r from-[#1E1B4B] to-[#3525cd] sm:h-40">
            {full && profile.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.coverUrl} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
          <div className="absolute -bottom-12 left-5 h-24 w-24 rounded-full border-4 border-white bg-white shadow sm:-bottom-14 sm:h-28 sm:w-28">
            {profile.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatarUrl} alt={profile.fullName} className="h-full w-full rounded-full object-cover" />
            ) : (
              <Initials name={profile.fullName} />
            )}
          </div>
        </div>

        <div className="px-5 pb-5 pt-14 sm:pt-16">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2 break-words font-heading text-xl font-bold text-[#0b1c30] sm:text-2xl">
                {profile.fullName}
                {profile.verified ? <ShieldCheck className="h-5 w-5 text-[#128807]" aria-label="Verified" /> : null}
              </h1>
              <p className="text-sm text-slate-500">@{profile.username}</p>
              {full && profile.location ? (
                <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {profile.location}
                </p>
              ) : null}
            </div>
            {profile.isSelf ? (
              <p className="rounded-full bg-[#eef2ff] px-3 py-1 text-xs font-semibold text-[#3525cd]">This is how others see you</p>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {blockedByMe ? null : <ConnectButton userId={profile.id} name={profile.fullName} />}
                {blockedByMe ? (
                  <button type="button" disabled={busy} className={QUIET} onClick={() => void act(() => unblockPerson(profile.id))}>
                    Unblock
                  </button>
                ) : (
                  // Block is never a main button: it waits in the More menu, and asks first.
                  <MoreMenu
                    label={`More actions for ${profile.fullName}`}
                    items={[
                      {
                        label: 'Block',
                        danger: true,
                        icon: <Ban className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />,
                        onSelect: () => setConfirmBlock(true),
                      },
                    ]}
                  />
                )}
              </div>
            )}
          </div>
          {confirmBlock && !blockedByMe ? (
            <div role="alertdialog" aria-label={`Block ${profile.fullName}`} className="mt-3 rounded-lg border border-[#e2e6ec] bg-[#f9fafb] p-3">
              <p className="text-[13px] leading-5 text-[#374151]">
                  Block {profile.fullName}? They won&apos;t be able to find you, connect with you or see your posts, and you won&apos;t see
                  theirs. You can undo this under My network → Blocked.
                </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button type="button" autoFocus disabled={busy} className={DANGER} onClick={() => void act(() => blockPerson(profile.id))}>
                  Confirm block
                </button>
                <button type="button" className={QUIET} onClick={() => setConfirmBlock(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
          {actionError ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{actionError}</p> : null}

          {full && profile.personas && profile.personas.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {profile.personas.map((role) => {
                const { label, Icon } = personaMeta(role);
                return (
                  <li key={role} className="inline-flex items-center gap-1.5 rounded-full bg-[#eef2ff] px-3 py-1 text-xs font-semibold text-[#3525cd]">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {label}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      </article>

      {!full ? (
        <div className={`${CARD} p-6 text-center text-sm text-slate-600`}>
          {blockedByMe
            ? 'You blocked this person.'
            : 'This person keeps the rest of their profile private. Connect with them to ask them to share more.'}
        </div>
      ) : (
        <>
          {profile.bio ? (
            <Section title="About">
              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{profile.bio}</p>
            </Section>
          ) : null}

          {profile.experience && profile.experience.length > 0 ? (
            <Section title="Experience" icon={<Briefcase className="h-4 w-4 text-[#3525cd]" aria-hidden="true" />}>
              <ul className="space-y-3">
                {profile.experience.map((item, index) => (
                  <li key={index}>
                    <p className="text-sm font-semibold text-[#0b1c30]">{item.title}</p>
                    <p className="text-sm text-slate-600">
                      {item.organisation}
                      {item.verified ? <span className="ml-2 text-xs font-semibold text-[#128807]">Verified</span> : null}
                    </p>
                    {years(item.startYear, item.endYear) ? <p className="text-xs text-slate-500">{years(item.startYear, item.endYear)}</p> : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {profile.education && profile.education.length > 0 ? (
            <Section title="Education" icon={<GraduationCap className="h-4 w-4 text-[#3525cd]" aria-hidden="true" />}>
              <ul className="space-y-3">
                {profile.education.map((item, index) => (
                  <li key={index}>
                    <p className="text-sm font-semibold text-[#0b1c30]">
                      {item.institution}
                      {item.verified ? <span className="ml-2 text-xs font-semibold text-[#128807]">Verified</span> : null}
                    </p>
                    <p className="text-sm text-slate-600">{[LEVELS[item.level] ?? item.level, item.degree].filter(Boolean).join(' · ')}</p>
                    {years(item.startYear, item.endYear) ? <p className="text-xs text-slate-500">{years(item.startYear, item.endYear)}</p> : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {profile.skills && profile.skills.length > 0 ? (
            <Section title="Skills">
              <ul className="flex flex-wrap gap-2">
                {profile.skills.map((skill) => (
                  <li key={skill} className="rounded-full border border-[#c3ceec] px-3 py-1 text-xs font-medium text-slate-700">
                    {skill}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {profile.certifications && profile.certifications.length > 0 ? (
            <Section title="Certifications" icon={<Award className="h-4 w-4 text-[#3525cd]" aria-hidden="true" />}>
              <ul className="space-y-2 text-sm text-slate-700">
                {profile.certifications.map((item, index) => (
                  <li key={index}>
                    <span className="font-semibold text-[#0b1c30]">{item.name}</span>
                    {item.issuer ? ` · ${item.issuer}` : ''}
                    {item.year ? ` · ${item.year}` : ''}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {profile.languages && profile.languages.length > 0 ? (
            <Section title="Languages" icon={<Languages className="h-4 w-4 text-[#3525cd]" aria-hidden="true" />}>
              <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
                {profile.languages.map((item, index) => (
                  <li key={index}>
                    {item.language}
                    {item.level ? <span className="text-slate-500"> ({item.level})</span> : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {profile.linkedin || profile.portfolio ? (
            <Section title="Links">
              <ul className="space-y-1 text-sm">
                {[
                  ['LinkedIn', profile.linkedin],
                  ['Portfolio', profile.portfolio],
                ].map(([label, href]) =>
                  href ? (
                    <li key={label}>
                      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-semibold text-[#3525cd] hover:underline">
                        {label}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </li>
                  ) : null,
                )}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </>
  );
}
