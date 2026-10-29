"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import AppShell from "@/components/app/AppShell";
import { creditUi, fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { PostsError, createDraft, getPost, publishPost, updateDraft, type PostRecord } from "@/lib/posts/api";
import { parseTags } from "@/lib/posts/drafts";
import { postTypeCode, postTypeLabel } from "@/lib/posts/types";

/**
 * Create a Post, laid out like the prototype dialog: a grid of post-type pills,
 * a title, the few fields that type needs, a description, and one Publish
 * action. Save draft and Publish both go to the posts service: a draft is saved
 * (and can be resumed with `?draft=<id>`), and Publish saves it and then spends
 * one credit in a single server-side step, so the server is the only authority
 * on credits and nothing is charged twice.
 */

const TITLE_MAX = 120;

type Group = "academic" | "startup" | "opportunity" | "challenge" | "other";

interface PostKind {
  label: string;
  icon: string; // stroked SVG path data, 24x24
  group: Group;
  titleLabel: string;
  placeholder: string;
}

/** The 15 post types, in the prototype's order. Labels match the landing page. */
const KINDS: readonly PostKind[] = [
  { label: "UG STEM Project", icon: "M2 9l10-5 10 5-10 5z M6 11v5c3 2 9 2 12 0v-5", group: "academic", titleLabel: "Project Title", placeholder: "e.g., Low-Cost LoRa Sensor Nodes..." },
  { label: "PG Project", icon: "M12 2 2 7l10 5 10-5z M2 17l10 5 10-5 M2 12l10 5 10-5", group: "academic", titleLabel: "Project Title", placeholder: "e.g., Adaptive Battery Management System..." },
  { label: "Thesis", icon: "M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z", group: "academic", titleLabel: "Thesis Title", placeholder: "e.g., A Study on Thin-Film Solar Efficiency..." },
  { label: "Research Paper", icon: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M16 13H8 M16 17H8", group: "academic", titleLabel: "Paper Title", placeholder: "e.g., Multispectral Crop Health Detection..." },
  { label: "Startup Idea", icon: "M9 18h6 M10 21h4 M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z", group: "startup", titleLabel: "Startup Idea Title", placeholder: "e.g., AgroSense Robotics" },
  { label: "Startup Venture", icon: "M5 15c-1 1-2 4-2 6 2 0 5-1 6-2 M14 4c3-1 6-1 6-1s0 3-1 6l-7 7-5-5z", group: "startup", titleLabel: "Venture Name", placeholder: "e.g., AgroSense Robotics Pvt. Ltd." },
  { label: "Internship Opening", icon: "M4 7h16v13H4z M9 7V4h6v3", group: "opportunity", titleLabel: "Internship Role", placeholder: "e.g., EV Battery Management Intern" },
  { label: "Job Opening", icon: "M4 21V3h10v18 M14 9h6v12 M8 7h2 M8 11h2 M8 15h2", group: "opportunity", titleLabel: "Job Title", placeholder: "e.g., Junior Robotics Engineer" },
  { label: "Freelance Gig", icon: "M3 5h18v11H3z M2 20h20", group: "opportunity", titleLabel: "Freelance Gig Title", placeholder: "e.g., Drone Telemetry Dashboard (Freelance)" },
  { label: "Problem Statement", icon: "M12 3 2 20h20z M12 10v5 M12 18h.01", group: "challenge", titleLabel: "Problem Statement Title", placeholder: "e.g., Low-Cost Water Quality Sensing..." },
  { label: "Hackathon", icon: "M5 21V4 M5 4h12l-2 4 2 4H5", group: "challenge", titleLabel: "Hackathon Title", placeholder: "e.g., National AgriTech Hackathon 2026" },
  { label: "Challenge/Competition", icon: "M8 4h8v6a4 4 0 0 1-8 0z M8 6H4v2a3 3 0 0 0 4 3 M16 6h4v2a3 3 0 0 1-4 3 M12 14v4 M9 21h6", group: "challenge", titleLabel: "Competition Title", placeholder: "e.g., Smart Mobility Design Challenge" },
  { label: "Funding Opportunity", icon: "M12 2v20 M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6", group: "other", titleLabel: "Funding Program Title", placeholder: "e.g., Atal New India Challenge" },
  { label: "Lab Resource", icon: "M9 3h6 M10 3v6L4 20h16l-6-11V3", group: "other", titleLabel: "Lab / Resource Name", placeholder: "e.g., PCB Prototyping Lab" },
  { label: "Mentor Opportunity", icon: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2", group: "other", titleLabel: "Mentorship Title", placeholder: "e.g., Robotics Career Mentorship" },
];

const FIELD =
  "w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500";

/** The prototype's two-column rows of extra fields, per group of types. */
const EXTRA: Record<Group, ReadonlyArray<{ key: string; label: string; options?: readonly string[] }>> = {
  academic: [
    { key: "domain", label: "Domain", options: ["Agriculture & Drone Systems", "EV Cells & Thermal Hardware", "Medical AI / BioTech", "Business & Management", "Computer Applications"] },
    { key: "mentor", label: "Mentor / Guide Name (Optional)" },
  ],
  startup: [
    { key: "stage", label: "Stage", options: ["Idea Stage", "MVP / Prototype", "Seed Funded", "Growth Stage"] },
    { key: "location", label: "Location (e.g., Bengaluru)" },
  ],
  opportunity: [
    { key: "company", label: "Company / Organization" },
    { key: "payment", label: "Payment", options: ["Paid", "Fee", "Free"] },
    { key: "rate", label: "Stipend / Salary" },
    { key: "location", label: "Location" },
  ],
  challenge: [
    { key: "sponsor", label: "Sponsoring Company / Body" },
    { key: "reward", label: "Reward / Stipend" },
  ],
  other: [
    { key: "provider", label: "Provider / Organization Name" },
    { key: "detail", label: "Amount / Location / Availability" },
  ],
};

/** One quiet line per pre-flight failure and wait, never blocking the composer. */
function PreflightNote({ status, message }: { status: CreditState["status"]; message?: string }) {
  if (status === "loading") {
    return (
      <p role="note" aria-label="Credits" className="mb-2 text-xs font-medium text-slate-600">
        Checking your credit balance…
      </p>
    );
  }
  if (status === "expired") {
    return (
      <p role="note" aria-label="Credits" className="mb-2 text-xs font-medium text-slate-600">
        Your session has ended. Sign in again to see your credit balance.
      </p>
    );
  }
  if (status === "unreachable") {
    return (
      <p role="note" aria-label="Credits" className="mb-2 text-xs font-medium text-slate-500">
        Could not check credits — the API cannot be reached right now.
      </p>
    );
  }
  if (status === "error") {
    return (
      <p role="note" aria-label="Credits" className="mb-2 text-xs font-medium text-slate-500">
        {message ? `Could not check credits: ${message}` : "Could not check credits."}
      </p>
    );
  }
  return null;
}

/** The credit line in the footer: quiet when balance is fine, a heads-up at zero. */
function CreditNote({ state }: { state: ReturnType<typeof creditUi> }) {
  if (!state.show) return null;
  if (!state.blocked) {
    return (
      <p role="note" aria-label="Credits" className="mb-2 text-xs font-medium text-slate-600">
        {state.note}
      </p>
    );
  }
  const route = topUpRoute();
  return (
    <div
      role="note"
      aria-label="Credits"
      className="mb-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-[#92400E]"
    >
      <p className="font-semibold">{state.zero ? 'You are out of credits' : 'Publishing is closed for now'}</p>
      <p>
        {state.zero
          ? `Looking through post types and saving drafts is free. Publishing needs a credit — top up to publish. (${state.note})`
          : state.note}
      </p>
      {route ? (
        <Link
          href={route}
          className="mt-1 inline-flex min-h-[28px] items-center rounded-lg border border-amber-400 bg-white px-2.5 font-semibold text-[#92400E] hover:bg-amber-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
        >
          Top up credits
        </Link>
      ) : (
        <p className="mt-1 font-medium">Top up is coming soon.</p>
      )}
    </div>
  );
}

function CreatePostForm() {
  const router = useRouter();
  const draftParam = useSearchParams()?.get("draft") ?? null;
  const [type, setType] = useState(KINDS[0].label);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tags, setTags] = useState("");
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [creditState, setCreditState] = useState<CreditState>({ status: 'loading' });
  const [submitting, setSubmitting] = useState(false);
  // The saved draft being edited, once there is one: its id, and the version to send back.
  const [draft, setDraft] = useState<{ id: string; version: number } | null>(null);
  const [loadingDraft, setLoadingDraft] = useState(Boolean(draftParam));
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // One pre-flight ask: the balance and whether the credit action is open. The
  // API does not exist yet, so this stays quiet until the posts service answers.
  useEffect(() => {
    let alive = true;
    fetchCreditState().then((s) => alive && setCreditState(s));
    return () => {
      alive = false;
    };
  }, []);

  // Resume: ?draft=<id> loads the saved draft into the form.
  useEffect(() => {
    if (!draftParam) return;
    let alive = true;
    getPost(draftParam)
      .then((post) => {
        if (!alive) return;
        if (post.status !== "draft") return setError("That post is already published.");
        setType(postTypeLabel(post.postType));
        setTitle(post.title ?? "");
        setBody(post.body ?? "");
        setTags((post.details.tags ?? []).join(", "));
        setExtra(post.details.fields ?? {});
        setDraft({ id: post.id, version: post.version });
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Could not open that draft."))
      .finally(() => alive && setLoadingDraft(false));
    return () => {
      alive = false;
    };
  }, [draftParam]);

  const kind = KINDS.find((k) => k.label === type);

  /** Title and description are needed before either action; returns the message, or null when fine. */
  function problem(): string | null {
    if (!type) return "Choose what you are posting.";
    if (!title.trim()) return "Add a title before saving.";
    if (body.trim().length < 10) return "Write a little more: at least 10 characters.";
    return null;
  }

  /** Saves the form as a draft on the server: a new one the first time, then edits to the same one. */
  async function persist(): Promise<PostRecord> {
    const code = postTypeCode(type);
    if (!code) throw new PostsError("Choose what you are posting.");
    const fields = Object.fromEntries(
      (kind ? EXTRA[kind.group] : [])
        .map((f) => [f.key, extra[f.key]?.trim() ?? ""] as const)
        .filter(([, value]) => value !== ""),
    );
    const input = {
      postType: code,
      title: title.trim(),
      body: body.trim(),
      details: { tags: parseTags(tags), fields },
    };
    const saved = draft ? await updateDraft(draft.id, draft.version, input) : await createDraft(input);
    if (mounted.current) setDraft({ id: saved.id, version: saved.version });
    return saved;
  }

  async function submit() {
    const message = problem();
    if (message) return setError(message);
    setSubmitting(true);
    setError(null);
    try {
      await persist();
      router.push("/home");
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : "Could not save the draft.");
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  }

  const credit = creditUi(creditState);
  // The server is the only authority at publish time too: the credit action
  // re-asks pre-flight instead of trusting the balance seen a moment ago, and
  // the publish call itself is checked again by the server, so a stale balance
  // is caught by the server's answer, never by client maths.
  const publishBlocked = credit.blocked;
  const publishReason = publishBlocked
    ? credit.zero
      ? "You are out of credits — publishing needs a credit."
      : credit.note
    : "Publishing uses one credit.";

  async function attemptPublish() {
    if (submitting) return;
    if (publishBlocked) {
      setError("No credits available: publishing needs a credit, and your balance is empty.");
      return;
    }
    const message = problem();
    if (message) return setError(message.replace("before saving", "before publishing"));

    setSubmitting(true);
    setError(null);
    const fresh = await fetchCreditState();
    if (!mounted.current) return;
    setCreditState(fresh);
    if (fresh.status === "expired") {
      setSubmitting(false);
      return setError("Your session has ended. Sign in again and try again.");
    }
    if (fresh.status === "ready" && !fresh.summary.publishable) {
      setSubmitting(false);
      return setError(
        fresh.summary.balance === 0
          ? "No credits left to publish — the server shows an empty balance. Your text is safe; top up and try again."
          : `The server is not allowing publishing right now (balance: ${fresh.summary.balance}). Your text is safe.`,
      );
    }

    // Anything else (including a pre-flight that could not be read) goes on to the
    // server, which decides at publish time.
    try {
      const saved = await persist();
      await publishPost(saved.id);
      router.push("/home");
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof PostsError && e.status === 402) {
        setCreditState({ status: "ready", summary: { accountType: "individual", balance: e.balance ?? 0, publishable: false } });
        setError("No credits left to publish. Your post is saved as a draft; top up and publish it from there.");
      } else if (e instanceof PostsError && e.status === 422) {
        setError(`Complete the ${(e.missing ?? ["post"]).join(" and ")} before publishing. Your text is saved as a draft.`);
      } else if (e instanceof PostsError && e.status === 409) {
        setError("This draft was changed somewhere else, so nothing was published. Reload the page to see the latest version.");
      } else {
        setError(e instanceof Error ? e.message : "Could not publish. Your text is kept below.");
      }
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  }

  const labelCls = "text-[10px] font-bold uppercase text-slate-500";

  return (
    <AppShell>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
        <section aria-labelledby="create-heading" className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-2">
              <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#FF9933]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M12 8v8M8 12h8" />
              </svg>
              <h1 id="create-heading" className="text-sm font-extrabold text-[#0F172A]">Create a Post</h1>
            </div>
            <Link href="/home" aria-label="Close" className="text-slate-400 hover:text-slate-600">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </Link>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">
            {loadingDraft ? "Opening your draft…" : draft ? "Editing your saved draft." : "Choose what you'd like to publish to the ecosystem."}
          </p>

          <div role="radiogroup" aria-label="Post type" className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {KINDS.map((k) => {
              const on = type === k.label;
              return (
                <button
                  key={k.label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    setType(k.label);
                    setError(null);
                  }}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[10px] font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:text-slate-800"}`}
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={k.icon} />
                  </svg>
                  {k.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-1">
            <label htmlFor="post-title" className={labelCls}>{kind?.titleLabel ?? "Title"}</label>
            <input
              id="post-title"
              value={title}
              maxLength={TITLE_MAX}
              onChange={(e) => {
                setTitle(e.target.value);
                setError(null);
              }}
              placeholder={kind?.placeholder ?? "e.g., Low-Cost LoRa Sensor Nodes..."}
              className="w-full rounded-lg border border-slate-200 p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {kind ? (
            <div className="grid grid-cols-2 gap-2">
              {EXTRA[kind.group].map((f) =>
                f.options ? (
                  <select
                    key={f.key}
                    aria-label={f.label}
                    value={extra[f.key] ?? f.options[0]}
                    onChange={(e) => setExtra((v) => ({ ...v, [f.key]: e.target.value }))}
                    className={FIELD}
                  >
                    {f.options.map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    key={f.key}
                    aria-label={f.label}
                    value={extra[f.key] ?? ""}
                    onChange={(e) => setExtra((v) => ({ ...v, [f.key]: e.target.value }))}
                    placeholder={`${f.label}...`}
                    className={FIELD}
                  />
                ),
              )}
            </div>
          ) : null}

          <div className="space-y-1">
            <label htmlFor="post-body" className={labelCls}>Description</label>
            <textarea
              id="post-body"
              rows={4}
              value={body}
              maxLength={5000}
              onChange={(e) => {
                setBody(e.target.value);
                setError(null);
              }}
              placeholder="Describe the details, requirements, or breakthroughs..."
              className={FIELD}
            />
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
            <label htmlFor="post-tags" className={`shrink-0 ${labelCls}`}>Tags</label>
            <input
              id="post-tags"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="robotics, iot, agriculture"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:ring-0"
            />
            <span className="shrink-0 text-[10px] text-slate-500">{body.length}/5000</span>
          </div>

          <div>
            {error ? <p role="alert" className="mb-2 text-xs font-medium text-rose-600">{error}</p> : null}
            <PreflightNote status={creditState.status} message={'message' in creditState ? creditState.message : undefined} />
            <CreditNote state={credit} />
            <button
              type="button"
              id="publish-button"
              aria-disabled={publishBlocked || submitting}
              aria-describedby="publish-reason"
              onClick={attemptPublish}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-xs font-bold text-white shadow transition-all hover:bg-indigo-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-indigo-600"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 2 11 13M22 2l-7 20-4-9-9-4z" />
              </svg>
              {submitting ? 'Publishing…' : 'Publish Post'}
            </button>
            <div className="mt-2 flex items-center justify-between gap-3">
              <p role="note" className="text-[11px] text-slate-500" id="publish-reason">
                {publishReason}
              </p>
              <button
                type="button"
                onClick={submit}
                disabled={submitting}
                className="shrink-0 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50"
              >
                Save draft
              </button>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

/** `useSearchParams` (for `?draft=`) needs a Suspense boundary above it to build. */
export default function CreatePostPage() {
  return (
    <Suspense fallback={null}>
      <CreatePostForm />
    </Suspense>
  );
}
