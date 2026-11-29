import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import type { FeedPost } from "@/features/feed/api/feed";
import { cardView, fieldText, teamMembersOf, type TeamMember } from "@/features/post/post-schema";
// The author's "Show to other users" switches (Settings → Profile section
// visibility). Until the profile API carries the author's preference, the
// switches stored in this browser are honoured here, exactly like the NDA
// ledger's local stage (lib/posts/nda.ts).
import { isSectionPublic } from "@/features/profile/sectionVisibility";
import { initialsOf } from "@/shared/utils/text";

import ConnectButton from "../../relationship/components/ConnectButton";
import Glyph from "../../../shared/ui/Glyph";
import type { Look } from "./PostCard";

/**
 * The prototype's left profile drawer for one post, in three screens:
 *
 *   author        - the post author's FULL profile: bio, role, affiliation
 *                   and contact/social links. This is what the card's author
 *                   block opens straight into.
 *   team          - the team as stacked compact cards, one per member,
 *                   clicked through to a member's full profile. This is what
 *                   the "Team Project" pill opens when there is more than
 *                   one member.
 *   member:<i>    - one member's FULL profile, reached from the team list,
 *                   with a back arrow to return to it. A single-member team
 *                   opens here directly (the pill skips the list).
 *
 * The screen stack always starts at the author, so "back" from either of the
 * other screens walks to the author and the drawer's root never dead-ends.
 * Slides in from the LEFT over a dimmed backdrop (the same panel My Profile
 * uses); closes on the ✕, a click outside or Esc.
 *
 * Every profile field comes from the feed's embedded `author.profile` -
 * nothing is fetched here. Team members are the post's own free-text field,
 * so their profile shows what the project recorded (name and project role)
 * and says plainly that no bio was shared, rather than inventing one.
 */

/** One screen of the drawer. `member:<i>` indexes into the post's team. */
type Panel = "author" | "team" | `member:${number}`;

const PATH = {
  close: "M6 6l12 12M18 6L6 18",
  back: "M19 12H5M12 19l-7-7 7-7",
  chevron: "M9 6l6 6-6 6",
  users: "M16 11a4 4 0 1 0-8 0M3 20a6 6 0 0 0 12 0M17 4a4 4 0 0 1 0 7M21 20a6 6 0 0 0-4-5.6",
  school: "M22 10 12 5 2 10l10 5 10-5zM6 12v5c3 3 9 3 12 0v-5",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
} as const;

const BANNER = "h-14 rounded-xl bg-gradient-to-r from-primary via-[#4f46e5] to-[#0D9488]";

const IDENTITY_PILL =
  "w-fit rounded-full border border-[#C7D2FE] bg-[#EEF2FF] px-2.5 py-1 text-xs font-semibold text-primary";

const MEMBER_PILL =
  "w-fit rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-xs font-semibold text-[#128807]";

/** What the drawer's header and dialog name say for each screen. */
function panelTitle(panel: Panel, postType: string): string {
  if (panel === "author") return "Author profile";
  if (postType === "research_paper") {
    return panel === "team" ? "Co-authors" : "Co-author profile";
  }
  if (panel === "team") return "Team members";
  return "Team member profile";
}

/** One titled white box of the profile, like My Profile's sections. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line-strong bg-white p-3.5 shadow-sm">
      <h3 className="text-xs font-black uppercase tracking-wider text-muted">{title}</h3>
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

/** The verified tick, for the badge or a verified entity. */
function VerifiedTick() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#128807]" fill="currentColor" aria-hidden="true">
      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
    </svg>
  );
}

/** Profile link keys in the words a person would use. */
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

const linkLabel = (key: string) =>
  LINK_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1).toLowerCase();

/** The author's full profile, straight from the feed's embedded profile. */
function AuthorProfile({ post, look }: { post: FeedPost; look: Look }) {
  const view = cardView(post.postType, post.details);
  const profile = post.author.profile;
  const avatarShape = look.square ? "rounded-xl" : "rounded-full";
  const accountRole = post.accountType.charAt(0).toUpperCase() + post.accountType.slice(1);
  const isVerifiedAccount = post.accountType === "organization" || post.accountType === "institution";
  const verified = profile?.verified === true || isVerifiedAccount;
  const individual = post.accountType === "individual";
  const affiliation = profile?.institution || fieldText(post.postType, post.details, "institution") || null;
  const links = [
    ...(profile?.portfolioUrl ? [{ label: "Portfolio", url: profile.portfolioUrl }] : []),
    ...Object.entries(profile?.socialLinks ?? {}).map(([key, url]) => ({ label: linkLabel(key), url })),
  ];

  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className={BANNER} />

      {/* Identity: the avatar hangs over the banner (a visual offset only)
          while the name, handle and role badges share ONE left-aligned
          column beside it - the badges line up under the name instead of
          tucking under the avatar, and no text rides up into the banner. */}
      <div className="flex items-start gap-3 px-1">
        {post.author.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img loading="lazy" decoding="async"
            src={post.author.avatarUrl}
            alt=""
            className={`relative -top-8 h-14 w-14 shrink-0 border-4 border-slate-50 object-cover ${avatarShape}`}
          />
        ) : (
          <span
            aria-hidden="true"
            className={`[font-family:var(--font-outfit),var(--font-inter),sans-serif] relative -top-8 flex h-14 w-14 shrink-0 items-center justify-center border-4 border-slate-50 text-base font-bold ${avatarShape} ${look.avatar}`}
          >
            {initialsOf(post.author.displayName)}
          </span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="break-words text-[15px] font-bold leading-tight text-ink">
              {post.author.displayName}
            </span>
            {verified ? <VerifiedTick /> : null}
          </span>
          {profile?.username || profile?.location ? (
            <span className="break-words text-xs text-muted">
              {profile.username ? `@${profile.username}` : null}
              {profile.username && profile.location ? " \u00b7 " : null}
              {profile.location ?? null}
            </span>
          ) : null}
          {/* Role: the personas the person picked, else the plain account kind. */}
          <span className="flex flex-wrap items-center gap-1.5">
            {profile && profile.roles.length > 0
              ? profile.roles.map((persona) => (
                  <span key={persona} className={IDENTITY_PILL}>
                    {persona}
                  </span>
                ))
              : <span className={IDENTITY_PILL}>{accountRole}</span>}
          </span>
        </div>
      </div>

      {/* Connect is offered for other people with a public profile; the id
          only comes with a public profile, and the server hides blocks. */}
      {individual && !post.mine && profile?.id ? <ConnectButton userId={profile.id} /> : null}

      {view.sub && view.sub !== affiliation ? (
        <p className="break-words text-xs text-muted">{view.sub}</p>
      ) : null}

      {profile === null ? (
        // The person set their profile to private/custom: name and picture
        // stay (they published the post), the profile body does not.
        <p className="rounded-xl border border-dashed border-line-strong bg-white p-3 text-xs italic text-muted">
          This profile is private.
        </p>
      ) : (
        <>
          {(profile?.bio || individual) && isSectionPublic("about") ? (
            <Section title="About">
              <p className="break-words text-sm leading-relaxed text-[#464555]">
                {profile?.bio || "No bio shared yet."}
              </p>
            </Section>
          ) : null}

          {affiliation ? (
            <Section title="Affiliation">
              <p className="flex items-start gap-2 text-sm text-[#464555]">
                <Glyph d={PATH.school} className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <span className="min-w-0 break-words">{affiliation}</span>
              </p>
            </Section>
          ) : null}

          {profile && profile.skills.length > 0 && isSectionPublic("skills") ? (
            <Section title="Skills">
              <ul className="flex flex-wrap gap-1.5">
                {profile.skills.map((skill) => (
                  <li key={skill} className={IDENTITY_PILL}>
                    {skill}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          {links.length > 0 ? (
            <Section title="Contact & links">
              <ul className="flex flex-col gap-2">
                {links.map(({ label, url }) => (
                  <li key={url}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-start gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 transition hover:border-[#b8b3ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Glyph d={PATH.link} className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-semibold text-primary">{label}</span>
                        <span className="truncate text-xs text-muted">{url}</span>
                      </span>
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The team as stacked compact cards; each one opens that member's profile. */
function TeamList({ members, onOpen }: { members: TeamMember[]; onOpen: (index: number) => void }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {members.map((member, index) => (
        <li key={`${member.name}:${index}`}>
          <button
            type="button"
            onClick={() => onOpen(index)}
            aria-label={`View profile of ${member.name}`}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-line-strong bg-white p-3 text-left shadow-sm transition hover:border-[#b8b3ff] hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <span
              aria-hidden="true"
              className="[font-family:var(--font-outfit),var(--font-inter),sans-serif] flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-sm font-bold text-primary"
            >
              {initialsOf(member.name)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-sm font-semibold leading-5 text-ink">{member.name}</span>
              <span className={MEMBER_PILL}>{member.role}</span>
            </span>
            <Glyph d={PATH.chevron} className="h-4 w-4 shrink-0 text-muted" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** One team member's full profile: what the project recorded, plainly. */
function MemberProfile({ post, member }: { post: FeedPost; member: TeamMember }) {
  return (
    <div className="flex flex-col gap-3">
      <div aria-hidden="true" className={BANNER} />

      {/* Same alignment as the author: the avatar hangs over the banner
          while the name and role badge share one left-aligned column. */}
      <div className="flex items-start gap-3 px-1">
        <span
          aria-hidden="true"
          className="[font-family:var(--font-outfit),var(--font-inter),sans-serif] relative -top-8 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-4 border-slate-50 bg-[#EEF2FF] text-base font-bold text-primary"
        >
          {initialsOf(member.name)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {member.username ? (
            <Link
              href={`/profile/${encodeURIComponent(member.username)}`}
              className="break-words text-[15px] font-bold leading-tight text-ink hover:underline"
            >
              {member.name}
            </Link>
          ) : (
            <span className="break-words text-[15px] font-bold leading-tight text-ink">{member.name}</span>
          )}
          <span className={MEMBER_PILL}>{member.role}</span>
          {member.organisation ? <span className="break-words text-xs text-muted">{member.organisation}</span> : null}
        </div>
      </div>

      <p className="break-words text-xs text-muted">
        Team member on{" "}
        <span className="font-semibold text-ink">{post.title ?? "this project"}</span>
      </p>

      {member.username ? (
        <Link
          href={`/profile/${encodeURIComponent(member.username)}`}
          className="self-start rounded-lg border border-primary/30 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary-soft"
        >
          View profile
        </Link>
      ) : null}
    </div>
  );
}

export default function PostAuthorsDrawer({
  post,
  look,
  initial = "author",
  onClose,
}: {
  post: FeedPost;
  /** The card's own look, so the author's picture matches the feed card. */
  look: Look;
  /** Which screen to open on: the author (from the author block), or the team / the one member (from the Team Project pill). */
  initial?: "author" | "team" | "member";
  onClose: () => void;
}) {
  const team = teamMembersOf(post.details);
  // The stack always begins at the author, so Back walks a real history and
  // the single-member case can still step back to the author's profile.
  const [stack, setStack] = useState<Panel[]>(() =>
    initial === "author" ? ["author"] : ["author", initial === "team" ? "team" : "member:0"],
  );

  const panel = stack[stack.length - 1];
  const memberIndex = panel.startsWith("member:") ? Number(panel.slice("member:".length)) : -1;
  const member = memberIndex >= 0 ? team[memberIndex] : undefined;

  const back = () => setStack((previous) => previous.slice(0, -1));
  const openMember = (index: number) => setStack((previous) => [...previous, `member:${index}`]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={panelTitle(panel, post.postType)}
        className="app-drawer-in fixed left-0 top-0 z-[70] flex h-full w-80 max-w-[85vw] flex-col gap-4 overflow-y-auto bg-slate-50 p-4 shadow-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="flex items-center justify-between gap-2 pb-1">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-black text-[#0F172A]">
            {stack.length > 1 ? (
              <button
                type="button"
                onClick={back}
                aria-label="Back to previous view"
                className="-ml-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-primary transition hover:bg-slate-200"
              >
                <Glyph d={PATH.back} className="h-4 w-4" />
              </button>
            ) : null}
            <Glyph d={PATH.users} className="h-4 w-4 shrink-0 text-indigo-600" />
            <span className="truncate">{panelTitle(panel, post.postType)}</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile panel"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted transition-all hover:bg-slate-200 hover:text-slate-600"
          >
            <Glyph d={PATH.close} className="h-4 w-4" />
          </button>
        </div>

        {panel === "author" ? (
          <AuthorProfile post={post} look={look} />
        ) : panel === "team" ? (
          <TeamList members={team} onOpen={openMember} />
        ) : member ? (
          <MemberProfile post={post} member={member} />
        ) : (
          // The team shrank under us (or an old link): fall back to the list.
          <TeamList members={team} onOpen={openMember} />
        )}
      </aside>
    </>
  );
}
