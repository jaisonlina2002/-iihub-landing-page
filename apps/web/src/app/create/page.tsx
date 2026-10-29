"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import AppShell from "@/components/app/AppShell";
import AttachmentUploader from "@/components/create/AttachmentUploader";
import { getErrorMessage } from "@/lib/api/client";
import { fetchPostCatalog } from "@/lib/api/posts";
import type { PostCatalog } from "@/lib/api/posts.types";
import { creditUi, fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { addDraft, parseTags } from "@/lib/posts/drafts";
import {
  defaultOptionFor,
  formForType,
  optionsFor,
  sortCatalogTypes,
  validateDraft,
  validatePublish,
  type ComposerField,
  type FieldErrors,
} from "@/lib/posts/post-form";

/**
 * Create post, laid out like the approved composer: header, the PST-02
 * catalog as a selectable grid, and the reference's per-type fields — a
 * titled first field, the type's own middle row, then the shared Description
 * box. Draft saving and publishing stay separate; publishing re-asks
 * pre-flight and, until PST-05 ships, says so without losing typed text.
 *
 * Fonts follow the team convention: Inter everywhere by default, Outfit only
 * via the `font-heading` class on headings — no font-family in styles here.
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

type CatalogState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; catalog: PostCatalog };

export default function CreatePostPage() {
  const router = useRouter();
  const [typeId, setTypeId] = useState("");
  // Values are kept per type: switching types swaps the visible fields, and
  // every type keeps whatever was typed into it — nothing is discarded and
  // nothing leaks from one type into another.
  const [valuesByType, setValuesByType] = useState<Record<string, Record<string, string>>>({});
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [creditState, setCreditState] = useState<CreditState>({ status: 'loading' });
  const [submitting, setSubmitting] = useState(false);
  const [catalogState, setCatalogState] = useState<CatalogState>({ status: "loading" });
  const [catalogAttempt, setCatalogAttempt] = useState(0);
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
    let mounted = true;
    fetchCreditState().then((s) => mounted && setCreditState(s));
    return () => {
      mounted = false;
    };
  }, []);

  // The catalog is public (PST-02) and always fetched, never duplicated in
  // the UI; a failure shows the reason with a retry instead of a stale list.
  useEffect(() => {
    let alive = true;
    setCatalogState({ status: "loading" });
    fetchPostCatalog()
      .then((catalog) => {
        if (alive) setCatalogState({ status: "ready", catalog });
      })
      .catch((err: unknown) => {
        if (alive) setCatalogState({ status: "error", message: getErrorMessage(err) });
      });
    return () => {
      alive = false;
    };
  }, [catalogAttempt]);

  const ready = catalogState.status === "ready" ? catalogState.catalog : null;
  const sortedTypes = ready ? sortCatalogTypes(ready.types) : [];
  const selectedType = sortedTypes.find((t) => t.id === typeId) ?? null;
  const domainLabel =
    selectedType && ready
      ? ready.domains.find((d) => d.id === selectedType.domain)?.label ?? ""
      : "";
  const domains = ready?.domains ?? [];
  const formCfg = formForType(typeId);
  const values = valuesByType[typeId] ?? {};
  const title = values.title ?? "";
  const body = values.body ?? "";

  function setValue(key: string, value: string) {
    setValuesByType((previous) => ({
      ...previous,
      [typeId]: { ...previous[typeId], [key]: value },
    }));
  }

  function clearField(field: ComposerField) {
    setError(null);
    setFieldErrors((previous) =>
      previous[field] ? { ...previous, [field]: undefined } : previous,
    );
  }

  function selectType(id: string) {
    setTypeId(id);
    setError(null);
    setFieldErrors((previous) =>
      previous.type ? { ...previous, type: undefined } : previous,
    );
  }

  function submit() {
    const result = validateDraft({ typeId, title, description: body });
    setFieldErrors(result.errors);
    if (result.first) return setError(result.first);
    const saved = addDraft({
      type: selectedType?.label ?? typeId,
      title: title.trim() || titleFrom(body),
      body: body.trim(),
      tags: parseTags(tags),
      mentor: (values.mentor ?? "").trim(),
      fields: Object.fromEntries(
        formCfg.fields.map((field) => [
          field.key,
          field.kind === "select"
            ? values[field.key] ?? defaultOptionFor(field, domains)
            : (values[field.key] ?? "").trim(),
        ]),
      ),
    });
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
    // Field validation first: the server never sees a half-empty publish.
    const result = validatePublish({ typeId, title, description: body });
    setFieldErrors(result.errors);
    if (result.first) return setError(result.first);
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
    if (fresh.status === 'ready' && !fresh.summary.canProceed) {
      return setError(
        fresh.summary.balance === 0
          ? "No credits left to publish — the server shows an empty balance. Your text is safe; top up and try again."
          : `The server is not allowing publishing right now (balance: ${fresh.summary.balance}). Your text is safe.`,
      );
    }
    setError("Publishing is coming soon. Your text is kept below so nothing is lost.");
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <section aria-labelledby="create-heading" className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <header className="flex items-start justify-between gap-3 border-b border-slate-200 bg-white px-5 py-4">
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FF9933] text-2xl font-bold leading-none text-white shadow-sm"
              >
                +
              </span>
              <div>
                <h1 id="create-heading" className="font-heading text-lg font-extrabold text-slate-900">
                  Create a Post
                </h1>
                <p className="mt-0.5 text-sm text-slate-500">
                  {"Choose what you'd like to publish to the ecosystem."}
                </p>
              </div>
            </div>
            <Link
              href="/home"
              aria-label="Close"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
            >
              ×
            </Link>
          </header>

          <div className="space-y-5 px-5 py-4">
            <section aria-labelledby="post-type-heading" className="space-y-2">
              <h2 id="post-type-heading" className="font-heading text-xs font-bold uppercase tracking-wide text-slate-600">
                Post type
              </h2>

              {catalogState.status === "loading" ? (
                <p role="status" className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                  Loading post types…
                </p>
              ) : catalogState.status === "error" ? (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700">
                  <p>Could not load the post types: {catalogState.message}</p>
                  <button
                    type="button"
                    onClick={() => setCatalogAttempt((n) => n + 1)}
                    className="mt-2 inline-flex min-h-[32px] cursor-pointer items-center rounded-lg border border-rose-300 bg-white px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                /* The approved reference is three columns at every width. */
                <div
                  role="listbox"
                  aria-label="Post type"
                  aria-describedby={fieldErrors.type ? "type-error" : undefined}
                  className="grid grid-cols-3 gap-2"
                >
                  {sortedTypes.map((t) => {
                    const selected = typeId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => selectType(t.id)}
                        className={`flex min-h-[48px] w-full cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 sm:gap-2 sm:text-sm ${
                          selected
                            ? "border-transparent bg-[#1E293B] text-white shadow-md"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                        }`}
                      >
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.5}
                          className={`h-4 w-4 shrink-0 ${selected ? "text-white" : "text-slate-400"}`}
                          aria-hidden="true"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9L20 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13Z"
                          />
                          <path strokeLinecap="round" d="M14 4v6h6" />
                        </svg>
                        <span className="min-w-0 flex-1">{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedType ? (
                <p className="text-xs text-slate-500">
                  {selectedType.label}
                  {domainLabel ? ` · ${domainLabel}` : ""}
                </p>
              ) : null}
              {fieldErrors.type ? (
                <p id="type-error" className="text-xs font-medium text-rose-600">
                  {fieldErrors.type}
                </p>
              ) : null}
            </section>

            {/* The reference composer's per-type fields: one renderer fed by
                POST_TYPE_FORMS, so no type ever grows bespoke markup. */}
            {selectedType ? (
              <div className="space-y-4">
                <div>
                  <label htmlFor="post-title" className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                    {formCfg.titleLabel}
                  </label>
                  <input
                    id="post-title"
                    type="text"
                    value={title}
                    maxLength={80}
                    placeholder={formCfg.titlePlaceholder}
                    aria-invalid={fieldErrors.title ? true : undefined}
                    aria-describedby={fieldErrors.title ? "title-error" : undefined}
                    onChange={(e) => {
                      setValue("title", e.target.value);
                      clearField("title");
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                  />
                  {fieldErrors.title ? (
                    <p id="title-error" className="mt-1 text-xs font-medium text-rose-600">
                      {fieldErrors.title}
                    </p>
                  ) : null}
                </div>

                {formCfg.fields.length > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {formCfg.fields.map((field) => {
                      if (field.kind === "select") {
                        const options = optionsFor(field, domains);
                        return (
                          <select
                            key={field.key}
                            aria-label={field.ariaLabel}
                            value={values[field.key] ?? defaultOptionFor(field, domains)}
                            onChange={(e) => {
                              setValue(field.key, e.target.value);
                              setError(null);
                            }}
                            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                          >
                            {options.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        );
                      }
                      return (
                        <input
                          key={field.key}
                          type="text"
                          aria-label={field.ariaLabel}
                          placeholder={field.placeholder}
                          value={values[field.key] ?? ""}
                          onChange={(e) => {
                            setValue(field.key, e.target.value);
                            setError(null);
                          }}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                        />
                      );
                    })}
                  </div>
                ) : null}

                <div>
                  <label htmlFor="post-body" className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                    Description
                  </label>
                  <textarea
                    id="post-body"
                    rows={7}
                    value={body}
                    maxLength={5000}
                    placeholder="Describe the details, requirements, or breakthroughs..."
                    aria-invalid={fieldErrors.description ? true : undefined}
                    aria-describedby={fieldErrors.description ? "description-error" : undefined}
                    onChange={(e) => {
                      setValue("body", e.target.value);
                      clearField("description");
                    }}
                    className="mt-1 w-full resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm leading-6 text-slate-900 placeholder:text-slate-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                  />
                  {fieldErrors.description ? (
                    <p id="description-error" className="mt-1 text-xs font-medium text-rose-600">
                      {fieldErrors.description}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-300 px-4 py-4 text-center text-sm text-slate-500">
                Choose a post type above to see its fields.
              </p>
            )}

            {/* PST-03 uploads need the server's post id, which PST-05 will
                create; until then files validate and queue here. */}
            <AttachmentUploader postId={null} />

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
