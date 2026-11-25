'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Award, Ban, Briefcase, ExternalLink, GraduationCap, Languages, MapPin, ShieldCheck } from 'lucide-react';

import AppShell from '@/shared/layout/AppShell';
import ConnectButton from '@/features/relationship/components/ConnectButton';
import MessageButton from '@/features/messaging/components/MessageButton';
import { getErrorMessage, isApiError } from '@/shared/api-client/client';
import { blockPerson, unblockPerson } from '@/features/relationship/api/network';
import { fetchPersonProfile, type PersonProfile } from '@/features/profile/api/people';
import { personaMeta } from '@/features/profile/persona';
import { initialsOf } from '@/shared/utils/text';
import { ProfileSkeleton } from '@/shared/layout/PageSkeletons';

const CARD = 'rounded-2xl border border-line-strong bg-white shadow-[0_1px_3px_rgba(30,27,75,0.08)]';
const BUTTON =
  'inline-flex min-h-[36px] cursor-pointer items-center justify-center rounded-full px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60';
const QUIET = `${BUTTON} border border-line-strong bg-white text-[#2b3a55] hover:bg-[#f4f7ff]`;
const DANGER = `${BUTTON} bg-danger text-white hover:bg-danger/90`;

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
    <span aria-hidden="true" className="flex h-full w-full items-center justify-center rounded-full bg-[#eef2ff] text-3xl font-bold text-primary">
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
          <div className="h-28 overflow-hidden rounded-t-2xl bg-gradient-to-r from-[#1E1B4B] to-primary sm:h-40">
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
              <h1 className="flex flex-wrap items-center gap-2 break-words font-heading text-xl font-bold text-ink sm:text-2xl">
                {profile.fullName}
                {profile.verified ? <ShieldCheck className="h-5 w-5 text-[#128807]" aria-label="Verified" /> : null}
              </h1>
              <p className="text-sm text-slate-500">@{profile.username}</p>
              {profile.headline ? <p className="mt-1 text-sm font-medium text-slate-700">{profile.headline}</p> : null}
              {full && profile.location ? (
                <p className="mt-1 flex items-center gap-1 text-sm text-slate-600">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  {profile.location}
                </p>
              ) : null}
            </div>
            {profile.isSelf ? (
              <p className="rounded-full bg-[#eef2ff] px-3 py-1 text-xs font-semibold text-primary">This is how others see you</p>
            ) : (
              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                {/* Message: drawn only when the one messaging rule allows it (connections,
                    age, blocks and the person's own setting are checked on the server). */}
                {blockedByMe ? null : <MessageButton userId={profile.id} name={profile.fullName} />}
                {blockedByMe ? (
                  <button type="button" disabled={busy} className={QUIET} onClick={() => void act(() => unblockPerson(profile.id))}>
                    Unblock
                  </button>
                ) : (
                  // Block is never a main button: it joins the one More menu beside Connect, and asks first.
                  <ConnectButton
                    userId={profile.id}
                    name={profile.fullName}
                    menuItems={[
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
            <div role="alertdialog" aria-label={`Block ${profile.fullName}`} className="motion-reveal mt-3 rounded-lg border border-[#e2e6ec] bg-[#f9fafb] p-3">
              <p className="text-[13px] leading-5 text-[#374151]">
                  Block {profile.fullName}? They won&apos;t be able to see your profile or contact you.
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
          {actionError ? <p role="alert" className="motion-reveal mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{actionError}</p> : null}

          {full && profile.personas && profile.personas.length > 0 ? (
            <ul className="mt-3 flex flex-wrap gap-2">
              {profile.personas.map((role) => {
                const { label, Icon } = personaMeta(role);
                return (
                  <li key={role} className="inline-flex items-center gap-1.5 rounded-full bg-[#eef2ff] px-3 py-1 text-xs font-semibold text-primary">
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
            : 'This profile is private. Connect to see the full profile.'}
        </div>
      ) : (
        <>
          {profile.bio ? (
            <Section title="About">
              <p className="whitespace-pre-line break-words text-sm leading-relaxed text-slate-700">{profile.bio}</p>
            </Section>
          ) : null}

          {profile.experience && profile.experience.length > 0 ? (
            <Section title="Experience" icon={<Briefcase className="h-4 w-4 text-primary" aria-hidden="true" />}>
              <ul className="space-y-3">
                {profile.experience.map((item, index) => (
                  <li key={index}>
                    <p className="text-sm font-semibold text-ink">{item.title}</p>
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
            <Section title="Education" icon={<GraduationCap className="h-4 w-4 text-primary" aria-hidden="true" />}>
              <ul className="space-y-3">
                {profile.education.map((item, index) => (
                  <li key={index}>
                    <p className="text-sm font-semibold text-ink">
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
                  <li key={skill} className="rounded-full border border-line-strong px-3 py-1 text-xs font-medium text-slate-700">
                    {skill}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {profile.certifications && profile.certifications.length > 0 ? (
            <Section title="Certifications" icon={<Award className="h-4 w-4 text-primary" aria-hidden="true" />}>
              <ul className="space-y-2 text-sm text-slate-700">
                {profile.certifications.map((item, index) => (
                  <li key={index}>
                    <span className="font-semibold text-ink">{item.name}</span>
                    {item.issuer ? ` · ${item.issuer}` : ''}
                    {item.year ? ` · ${item.year}` : ''}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {profile.languages && profile.languages.length > 0 ? (
            <Section title="Languages" icon={<Languages className="h-4 w-4 text-primary" aria-hidden="true" />}>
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
                      <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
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
