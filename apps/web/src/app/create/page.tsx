"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import AppShell from "@/components/app/AppShell";
import Avatar from "@/components/app/Avatar";
import { useMe } from "@/components/app/useMe";
import { POST_DOMAINS } from "@/components/landing/content";
import { creditUi, fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { addDraft, parseTags } from "@/lib/posts/drafts";

/**
 * Create post, laid out like a composer dialog: who is posting and what kind
 * of post, a plain text area, tags, and one action. Publishing needs the posts
 * service, which does not exist yet, so the button saves a draft on this
 * device and the screen says so.
 */

const TITLE_MAX = 80;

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

/** The first line of the post, shortened: it names the post in the feed. */
function titleFrom(body: string) {
  const first = body.trim().split("\n")[0];
  return first.length > TITLE_MAX ? `${first.slice(0, TITLE_MAX - 1)}…` : first;
}

export default function CreatePostPage() {
  const router = useRouter();
  const { me } = useMe();
  const [type, setType] = useState("");
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [creditState, setCreditState] = useState<CreditState>({ status: 'loading' });
  const [submitting, setSubmitting] = useState(false);
  const picker = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => area.current?.focus(), []);

  // One pre-flight ask: the balance and whether the credit action is open. The
  // API does not exist yet, so this stays quiet until the posts service answers.
  useEffect(() => {
    let mounted = true;
    fetchCreditState().then((s) => mounted && setCreditState(s));
    return () => {
      mounted = false;
    };
  }, []);
  // Close the type list on an outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!picker.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function submit() {
    if (!type) return setError("Choose what you are posting.");
    if (body.trim().length < 10) return setError("Write a little more: at least 10 characters.");
    const saved = addDraft({ type, title: titleFrom(body), body: body.trim(), tags: parseTags(tags) });
    if (!saved) return setError("This browser would not save the draft. Check that storage is allowed and try again.");
    router.push("/home");
  }

  const credit = creditUi(creditState);
  // The server is the only authority at publish time too: the credit action
  // re-asks pre-flight instead of trusting the balance seen a moment ago, so a
  // stale balance is caught by the server's answer, never by client maths.
  const publishBlocked = credit.blocked;
  const publishReason = publishBlocked
    ? credit.zero
      ? "You are out of credits — publishing needs a credit."
      : credit.note
    : "Publishing is coming soon.";

  async function attemptPublish() {
    if (publishBlocked) {
      setError("No credits available: publishing needs a credit, and your balance is empty.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const fresh = await fetchCreditState();
    if (!mounted) return;
    setCreditState(fresh);
    setSubmitting(false);
    if (fresh.status === 'expired') return setError("Your session has ended. Sign in again and try again.");
    if (fresh.status === 'unreachable') return setError("Publishing is coming soon. (Could not verify credits: the API cannot be reached.)");
    if (fresh.status === 'error') return setError(`Publishing is coming soon. (The server said: ${fresh.message})`);
    if (fresh.status === 'ready' && !fresh.summary.publishable) {
      return setError(
        fresh.summary.balance === 0
          ? "No credits left to publish — the server shows an empty balance. Your text is safe; top up and try again."
          : `The server is not allowing publishing right now (balance: ${fresh.summary.balance}). Your text is safe.`,
      );
    }
    setError("Publishing is coming soon. Your text is kept below so nothing is lost.");
  }

  const name = me?.username ?? "";

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <section aria-labelledby="create-heading" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex items-start justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-[#0F172A] via-[#1E1B4B] to-[#0F172A] px-5 py-4 text-white">
            <div className="flex items-center gap-3">
              <Avatar src={me?.avatarUrl} name={name} size={56} />
              <div ref={picker} className="relative">
                <h1 id="create-heading" className="text-base font-extrabold text-white">
                  {name ? `@${name}` : "Create a post"}
                </h1>
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={open}
                  onClick={() => setOpen((v) => !v)}
                  className="mt-1 inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-full border border-indigo-300 bg-indigo-50 px-3 text-xs font-bold text-indigo-700 hover:bg-indigo-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                >
                  {type || "Choose post type"}
                  <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true">
                    <path d="M5.5 7.5 10 12l4.5-4.5-1.1-1.1L10 9.8 6.6 6.4z" />
                  </svg>
                </button>

                {open ? (
                  <div role="listbox" aria-label="Post type" className="absolute left-0 top-full z-20 mt-2 max-h-72 w-72 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                    {POST_DOMAINS.map((domain) => (
                      <div key={domain.title} role="group" aria-label={domain.title}>
                        <p className="px-4 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{domain.title}</p>
                        {domain.items.map((item) => (
                          <button
                            key={item}
                            type="button"
                            role="option"
                            aria-selected={type === item}
                            onClick={() => {
                              setType(item);
                              setOpen(false);
                              setError(null);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between px-4 py-2 text-left text-sm hover:bg-slate-100 ${type === item ? "font-semibold text-slate-900" : "text-slate-700"}`}
                          >
                            {item}
                            {type === item ? <span aria-hidden="true">✓</span> : null}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
            <Link href="/home" aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-xl leading-none text-slate-300 hover:bg-white/10">
              ×
            </Link>
          </header>

          <div className="px-5 pt-3">
            <label htmlFor="post-body" className="sr-only">What do you want to talk about?</label>
            <textarea
              ref={area}
              id="post-body"
              rows={9}
              value={body}
              maxLength={5000}
              onChange={(e) => {
                setBody(e.target.value);
                setError(null);
              }}
              placeholder="What do you want to talk about?"
              className="w-full resize-none border-0 bg-transparent p-0 text-base leading-7 text-slate-900 outline-none placeholder:text-slate-500 focus:ring-0"
            />
            <div className="flex items-center gap-2 border-t border-slate-200 py-3">
              <label htmlFor="post-tags" className="shrink-0 text-sm font-semibold text-slate-700">Tags</label>
              <input
                id="post-tags"
                value={tags}
                onChange={(e) => setTags(e.target.value)}
                placeholder="robotics, iot, agriculture"
                className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:ring-0"
              />
              <span className="shrink-0 text-xs text-slate-500">{body.length}/5000</span>
            </div>
          </div>

          <footer className="border-t border-slate-200 bg-slate-50 px-5 py-3">
            {error ? <p role="alert" className="mb-2 text-sm font-medium text-rose-600">{error}</p> : null}
            <PreflightNote status={creditState.status} message={'message' in creditState ? creditState.message : undefined} />
            <CreditNote state={credit} />
            <div className="flex items-center justify-between gap-3">
              <p role="note" className="text-xs text-slate-500" id="publish-reason">
                {publishReason}
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  id="publish-button"
                  aria-disabled={publishBlocked || submitting}
                  aria-describedby="publish-reason"
                  onClick={attemptPublish}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-white"
                >
                  {submitting ? 'Checking…' : 'Publish'}
                </button>
                <button
                  type="button"
                  onClick={submit}
                  className="inline-flex min-h-[40px] cursor-pointer items-center rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-6 text-sm font-bold text-white shadow-md transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50"
                >
                  Save draft
                </button>
              </div>
            </div>
          </footer>
        </section>
      </div>
    </AppShell>
  );
}
