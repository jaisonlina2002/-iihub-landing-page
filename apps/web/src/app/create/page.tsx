"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import AppShell from "@/components/app/AppShell";
import AttachmentUploader from "@/components/create/AttachmentUploader";
import { Icon } from "@/components/landing/icons";
import { getErrorMessage } from "@/lib/api/client";
import {
  createDraft,
  draftFailure,
  publishDraft,
  updateDraft,
  type ServerPost,
} from "@/lib/api/drafts";
import { fetchPostCatalog } from "@/lib/api/posts";
import type { PostCatalog } from "@/lib/api/posts.types";
// The resume path (?draft=<id>) reads the draft through the S5-frontend
// client; our own save/publish calls stay in @/lib/api/posts.
import { getPost } from "@/lib/posts/api";
import Glyph from "@/components/app/Glyph";
import { ICON } from "@/components/app/icons";
import { creditUi, fetchCreditState, topUpRoute, type CreditState } from "@/lib/posts/credits";
import { parseTags } from "@/lib/posts/drafts";
import {
  bodyFieldFor,
  descriptionText,
  formForType,
  iconForType,
  sortCatalogTypes,
  validateDraft,
  validatePublish,
  type ComposerField,
  type FieldErrors,
} from "@/lib/posts/post-form";
import { detailErrors, detailsFromValues, type DetailErrors } from "@/lib/posts/post-schema";
import TypeFields from "@/components/create/TypeFields";

/**
 * Create post: milestone-2's dialog chrome (fixed overlay, compact composer
 * footer) with their split of the composer — the post-type pills and the
 * per-type dynamic fields are milestone-2's design, while everything below
 * stays as our task built it: the shared Description box (with its count),
 * the attachments uploader, milestone-2's Tags box below the attachments
 * (the tags ride inside `details` since the API has no tags column), and
 * separate Save draft / Publish actions with the credit check strip.
 * The pills pick from the PST-02 catalog (never a second hardcoded list)
 * with one icon per type (iconForType). Drafts and publishing talk to the
 * real PST-05 routes — create, edit with the loaded version, publish
 * spending one credit — so nothing lives only in browser storage and
 * nothing is stubbed.
 *
 * Fonts follow the team convention: Inter everywhere by default, Outfit only
 * via the `font-heading` class on headings — no font-family in styles here.
 */

const TITLE_MAX = 120;

/** One quiet line per check failure and wait, never blocking the composer. */
function CreditCheckNote({ status, message }: { status: CreditState["status"]; message?: string }) {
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
      className="mb-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-[#92400E]"
    >
      <p className="font-semibold">{state.zero ? 'You are out of credits' : 'Publishing is closed for now'}</p>
      <p className="hidden sm:block">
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

/** One colour per post domain, matching the home page tiles. */
const DOMAIN_TONE: Record<string, { box: string; ring: string; icon: string }> = {
  academic_research: { box: "bg-indigo-50 text-indigo-700", ring: "border-indigo-500", icon: ICON.academic },
  ventures_innovation: { box: "bg-emerald-50 text-emerald-700", ring: "border-emerald-500", icon: ICON.bulb },
  talent_opportunities: { box: "bg-amber-50 text-amber-700", ring: "border-amber-500", icon: ICON.briefcase },
  ecosystem_enablement: { box: "bg-violet-50 text-violet-700", ring: "border-violet-500", icon: ICON.network },
};

type CatalogState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; catalog: PostCatalog };

/** The draft as the server knows it: its id picks the version for the next save. */
interface DraftRef {
  id: string;
  version: number;
}

function CreatePostForm() {
  const router = useRouter();
  const draftParam = useSearchParams()?.get("draft") ?? null;
  const [typeId, setTypeId] = useState("");
  // True while `?draft=<id>` is being opened: the form is filled in one shot
  // and neither action may run against a half-loaded draft.
  const [loadingDraft, setLoadingDraft] = useState(Boolean(draftParam));
  // Values are kept per type: switching types swaps the visible fields, and
  // every type keeps whatever was typed into it — nothing is discarded and
  // nothing leaks from one type into another.
  const [valuesByType, setValuesByType] = useState<Record<string, Record<string, string>>>({});
  // Tags belong to the post, not to one type, so they live outside the
  // per-type values and follow the draft into `details.tags`.
  const [tags, setTags] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  // Required type-specific fields still empty at publish, by field key.
  const [detailErrs, setDetailErrs] = useState<DetailErrors>({});
  const [creditState, setCreditState] = useState<CreditState>({ status: 'loading' });
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [draft, setDraft] = useState<DraftRef | null>(null);
  const [catalogState, setCatalogState] = useState<CatalogState>({ status: "loading" });
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const mounted = useRef(true);

  // The account the credit check just reported. The composer always posts as
  // the session's own account, so an organisation/institution session gets
  // the org top bar and comes back to the org workspace instead of the
  // person's feed. Until that check answers — or if it cannot — the person's
  // routes stand, exactly as before organisation posting opened.
  const accountType = creditState.status === "ready" ? creditState.summary.accountType : "individual";
  const orgPosting = accountType === "organization" || accountType === "institution";
  const homeRoute = orgPosting ? "/org/feed" : "/feed";

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // One check ask: the balance and whether the credit action is open.
  useEffect(() => {
    let alive = true;
    fetchCreditState().then((s) => alive && setCreditState(s));
    return () => {
      alive = false;
    };
  }, []);

  // Resume: ?draft=<id> opens the saved draft into the form — its id and
  // version feed the same draft the attachments uploader appends to. The
  // details are read defensively: drafts saved here store a flat record
  // (field keys plus a comma-joined `tags` string), while the S5-frontend
  // client wrote `{ tags: string[], fields }` — both load.
  useEffect(() => {
    if (!draftParam) return;
    let alive = true;
    getPost(draftParam)
      .then((post) => {
        if (!alive) return;
        if (post.status !== "draft") {
          setError("That post is already published.");
          return;
        }
        const details = (post.details ?? {}) as Record<string, unknown>;
        const rawTags = details.tags;
        setTags(
          Array.isArray(rawTags)
            ? rawTags.join(", ")
            : typeof rawTags === "string"
              ? rawTags
              : "",
        );
        // Copy everything except the two fields handled separately below
        // (tags goes to the tag-state, fields to `nested`).
        const flat: Record<string, string> = {};
        for (const [key, value] of Object.entries(details)) {
          if (key === 'tags' || key === 'fields') continue;
          if (typeof value === 'string') flat[key] = value;
        }
        const nested =
          details.fields && typeof details.fields === "object"
            ? (details.fields as Record<string, string>)
            : {};
        // Older drafts may carry their main text only in `body`. When this
        // type shows that text in its own field, seed the field too so the
        // editor never looks empty (the body still takes precedence on save).
        const bodyKey = bodyFieldFor(post.postType);
        const loadedBody = (post.body ?? "").trim();
        if (
          bodyKey &&
          loadedBody &&
          !(flat[bodyKey] ?? nested[bodyKey] ?? "").trim()
        ) {
          flat[bodyKey] = loadedBody;
        }
        setValuesByType((previous) => ({
          ...previous,
          [post.postType]: {
            ...previous[post.postType],
            ...flat,
            ...nested,
            title: post.title ?? "",
            body: post.body ?? "",
          },
        }));
        // The catalog effect keeps a type only when none is chosen yet, so
        // the resumed type is never overwritten by the first-tile preselect.
        setTypeId(post.postType);
        setDraft({ id: post.id, version: post.version });
      })
      .catch((e: unknown) => {
        if (!alive) return;
        // A 404 means gone-or-not-yours (the service never says which, so we
        // do not either); every other failure keeps the server's own words.
        const status =
          typeof e === "object" && e !== null && "status" in e
            ? (e as { status?: number }).status
            : undefined;
        setError(
          status === 404
            ? "That draft is no longer available — it may have been deleted."
            : getErrorMessage(e) || "Could not open that draft.",
        );
      })
      .finally(() => {
        if (alive) setLoadingDraft(false);
      });
    return () => {
      alive = false;
    };
  }, [draftParam]);

  // The catalog is public (PST-02) and always fetched, never duplicated in
  // the UI; a failure shows the reason with a retry instead of a stale list.
  // Milestone-2's modal opens with a type already chosen, so the first tile
  // of the sorted catalog is selected as soon as it arrives — the fields are
  // on screen at once, and a type error raised while loading is resolved.
  useEffect(() => {
    let alive = true;
    setCatalogState({ status: "loading" });
    fetchPostCatalog()
      .then((catalog) => {
        if (!alive) return;
        setCatalogState({ status: "ready", catalog });
        setTypeId((current) => current || sortCatalogTypes(catalog.types)[0]?.id || "");
        setFieldErrors((previous) =>
          previous.type ? { ...previous, type: undefined } : previous,
        );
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
  const domains = ready?.domains ?? [];
  const activeDomain = selectedType?.domain ?? domains[0]?.id;
  const activeDomainInfo = domains.find((d) => d.id === activeDomain);
  const formCfg = formForType(typeId);
  const values = valuesByType[typeId] ?? {};
  const title = values.title ?? "";
  const body = values.body ?? "";
  // A type with its own long-form field (startup_idea's Problem statement,
  // freelance_gig's Scope of work) may leave the shared Description empty and
  // still be complete: that field is the post body for this type.
  const bodyField = bodyFieldFor(typeId);
  const bodyText = descriptionText({
    typeId,
    title,
    description: body,
    details: values,
  });
  const bodyFieldLabel = bodyField
    ? formCfg.fields.find((f) => f.key === bodyField)?.label ?? "field above"
    : null;

  function setValue(key: string, value: string) {
    setValuesByType((previous) => ({
      ...previous,
      [typeId]: { ...previous[typeId], [key]: value },
    }));
    setDetailErrs((previous) => {
      if (!previous[key]) return previous;
      const rest = { ...previous };
      delete rest[key];
      return rest;
    });
    // Editing the type's own long-form field also resolves the shared
    // description rule, so its stale message disappears as soon as they type.
    if (bodyField && key === bodyField) clearField("description");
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
    setDetailErrs({});
    setFieldErrors((previous) =>
      previous.type ? { ...previous, type: undefined } : previous,
    );
  }

  /** This type's own fields as the draft's `details`: only the ones filled in, plus the tags. */
  function detailsFor(): Record<string, string> {
    return {
      ...detailsFromValues(typeId, values),
      // The API has no tags column; the parsed tags ride inside details so
      // nothing typed here is dropped on the way to the server.
      tags: parseTags(tags).join(', '),
    };
  }

  /** Create the server draft, or edit the one already loaded (its version). */
  function saveDraftOnServer(): Promise<ServerPost> {
    const input = {
      postType: typeId,
      title: title.trim(),
      body: bodyText,
      details: detailsFor(),
    };
    return draft
      ? updateDraft(draft.id, { ...input, expectedVersion: draft.version })
      : createDraft(input);
  }

  /** What a failed save says; the typed text always stays on screen. */
  function draftSaveError(err: unknown): string {
    const info = draftFailure(err);
    if (info.status === 401) {
      return "Your session has ended. Sign in again, then save again — your text is kept below.";
    }
    if (info.status === undefined) {
      return "Could not save the draft: the API cannot be reached. Your text is kept below.";
    }
    return `Could not save the draft: ${info.message}`;
  }

  /** What a failed publish says; the draft stays a draft and text is kept. */
  function publishFailureMessage(err: unknown): string {
    const info = draftFailure(err);
    if (info.status === 401) return "Your session has ended. Sign in again and try again.";
    if (info.status === 402) {
      // Re-read check so the credit row shows the server's balance again.
      void fetchCreditState().then((s) => mounted.current && setCreditState(s));
      return `${info.message || 'The server would not spend a credit.'} Your draft stays a draft; nothing was lost.`;
    }
    if (info.status === 422) {
      const missing = info.missing ?? [];
      if (missing.length > 0) {
        setFieldErrors((previous) => ({
          ...previous,
          title: missing.includes("title")
            ? "The server needs a title before this can publish."
            : previous.title,
          description: missing.includes("body")
            ? "The server needs a description before this can publish."
            : previous.description,
        }));
        const labels = missing.map((m) => (m === "body" ? "description" : m));
        return `Still needed to publish: ${labels.join(" and ")}. Your text is kept below.`;
      }
      return info.message;
    }
    if (info.status === 409) {
      return "This draft was changed somewhere else (another tab) or was already published. Reload to pick it up — nothing typed here was lost.";
    }
    if (info.status === 404) {
      setDraft(null);
      return "That draft is no longer on the server. Save it again, then publish — your text is kept below.";
    }
    return info.message;
  }

  async function submit() {
    if (saving || publishing || loadingDraft) return;
    const result = validateDraft({ typeId, title, description: body, details: values });
    setFieldErrors(result.errors);
    if (result.first) return setError(result.first);
    setError(null);
    setSaving(true);
    try {
      const post = await saveDraftOnServer();
      if (!mounted.current) return;
      setDraft({ id: post.id, version: post.version });
      setSaving(false);
      // A saved draft belongs where this account reads its drafts: the
      // organisation's drafts list, the person's feed (whose drafts tab).
      router.push(orgPosting ? "/org/drafts" : "/feed");
    } catch (err) {
      if (!mounted.current) return;
      setSaving(false);
      setError(draftSaveError(err));
    }
  }

  const credit = creditUi(creditState);
  // The server is the only authority at publish time too: the credit action
  // re-asks check instead of trusting the balance seen a moment ago, so a
  // stale balance is caught by the server's answer, never by client maths.
  const publishBlocked = credit.blocked;
  const publishReason = publishBlocked
    ? credit.zero
      ? "You are out of credits — publishing needs a credit."
      : credit.note
    : "Publishing spends one credit; saving drafts is free.";

  async function attemptPublish() {
    if (saving || publishing || loadingDraft) return;
    // Field validation first: the server never sees a half-empty publish.
    const result = validatePublish({ typeId, title, description: body, details: values });
    setFieldErrors(result.errors);
    if (result.first) return setError(result.first);
    // Then this type's own required fields (a draft never needs them).
    const missing = detailErrors(typeId, values);
    setDetailErrs(missing);
    const missingLabels = formCfg.fields.filter((f) => missing[f.key]).map((f) => f.label);
    if (missingLabels.length > 0) {
      return setError(`Complete the required fields before publishing: ${missingLabels.join(", ")}.`);
    }
    if (publishBlocked) {
      setError("No credits available: publishing needs a credit, and your balance is empty.");
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      // 1) Fresh check: the balance and the decision come from the server.
      const fresh = await fetchCreditState();
      if (!mounted.current) return;
      setCreditState(fresh);
      if (fresh.status === 'expired') {
        setError("Your session has ended. Sign in again and try again.");
        return;
      }
      if (fresh.status === 'unreachable') {
        setError("Could not verify credits: the API cannot be reached. Your text is kept below so nothing is lost.");
        return;
      }
      if (fresh.status === 'error') {
        setError(`The server said: ${fresh.message}. Nothing was published; your text is kept below.`);
        return;
      }
      if (fresh.status !== 'ready') {
        setError("The credit check did not answer clearly, so nothing was published. Your text is kept below.");
        return;
      }
      if (!fresh.summary.canPublish) {
        setError(
          fresh.summary.balance === 0
            ? "No credits left to publish — the server shows an empty balance. Your text is safe; top up and try again."
            : `The server is not allowing publishing right now (balance: ${fresh.summary.balance}). Your text is safe.`,
        );
        return;
      }

      // 2) Make the server copy current (create, or edit with the loaded version),
      //    then 3) publish it. Any failure lands in publishFailureMessage with
      //    the draft still a draft and everything typed still on screen.
      try {
        const post = await saveDraftOnServer();
        if (!mounted.current) return;
        setDraft({ id: post.id, version: post.version });
        try {
          await publishDraft(post.id);
          if (!mounted.current) return;
          router.push(homeRoute);
        } catch (publishErr) {
          if (mounted.current) setError(publishFailureMessage(publishErr));
        }
      } catch (saveErr) {
        if (mounted.current) setError(draftSaveError(saveErr));
      }
    } finally {
      if (mounted.current) setPublishing(false);
    }
  }

  // The title is milestone-2's own input: same compact sizing, plain white,
  // while their extra fields below sit on slate-50.
  const titleInput =
    "w-full rounded-lg border border-slate-200 p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40";
  const labelCls = "block text-[10px] font-bold uppercase text-slate-500";

  return (
    <AppShell
      variant={orgPosting ? "org" : "person"}
      credits={creditState.status === "ready" ? creditState.summary.balance : null}
    >
      {/* milestone-2's dialog chrome: the composer sits on a fixed overlay. */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-white sm:bg-slate-900/60 sm:p-4 sm:backdrop-blur-sm">
        <section
          aria-labelledby="create-heading"
          className="flex h-full w-full min-w-0 max-w-lg flex-col overflow-hidden bg-white sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-2xl"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 sm:items-start sm:border-0 sm:px-6 sm:pb-0 sm:pt-6">
            <div className="flex items-center gap-2">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5 shrink-0 text-[#FF9933]"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <path d="M12 8v8M8 12h8" />
              </svg>
              <h1 id="create-heading" className="font-heading text-sm font-extrabold text-[#0F172A]">
                Create a Post
              </h1>
            </div>
            <Link
              href={homeRoute}
              aria-label="Close"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </Link>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-4 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden">
          <p className={`text-xs leading-relaxed text-slate-500 ${loadingDraft || draft ? "" : "hidden sm:block"}`}>
            {loadingDraft
              ? "Opening your draft…"
              : draft
                ? "Editing your saved draft."
                : "Choose what you'd like to publish to the ecosystem."}
          </p>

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
              /* Milestone-2's pill tiles (radiogroup of small bold tiles),
                 kept in the approved three-column grid at every width and
                 with our own one-icon-per-type set (iconForType). */
              <>
              <div role="radiogroup" aria-label="Post category" className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 [&>*]:min-w-0">
                {domains.map((d) => {
                  const on = d.id === activeDomain;
                  const tone = DOMAIN_TONE[d.id];
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        const first = sortedTypes.find((t) => t.domain === d.id);
                        if (first) selectType(first.id);
                      }}
                      className={`flex min-h-[64px] cursor-pointer flex-col items-start justify-between gap-1.5 rounded-xl border-2 px-2.5 py-2.5 text-left text-[11px] font-extrabold leading-4 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 ${tone.box} ${on ? tone.ring : "border-transparent"}`}
                    >
                      <Glyph d={tone.icon} className="h-5 w-5 shrink-0" />
                      <span>{d.label}</span>
                    </button>
                  );
                })}
              </div>
              {activeDomainInfo ? (
                <p className="mb-3 text-xs leading-5 text-slate-600">{activeDomainInfo.blurb}</p>
              ) : null}
              <div
                role="radiogroup"
                aria-label="Post type"
                aria-describedby={fieldErrors.type ? "type-error" : undefined}
                className="grid grid-cols-2 gap-2 sm:grid-cols-3 [&>*]:min-w-0"
              >
                {sortedTypes.filter((t) => t.domain === activeDomain).map((t) => {
                  const selected = typeId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => selectType(t.id)}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left text-[10px] font-bold focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 ${
                        selected
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-600 hover:text-slate-800"
                      }`}
                    >
                      <Icon
                        name={iconForType(t.id)}
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      {t.label}
                    </button>
                  );
                })}
              </div>
              </>
            )}

            {fieldErrors.type ? (
              <p id="type-error" className="text-xs font-medium text-rose-600">
                {fieldErrors.type}
              </p>
            ) : null}
          </section>

          {/* The reference composer's per-type fields in the modal's compact
              two-column rows: one renderer fed by POST_TYPE_FORMS, so no type
              ever grows bespoke markup. */}
          {selectedType ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="post-title" className={labelCls}>
                  {formCfg.titleLabel}
                </label>
                <input
                  id="post-title"
                  type="text"
                  value={title}
                  maxLength={TITLE_MAX}
                  placeholder={formCfg.titlePlaceholder}
                  aria-invalid={fieldErrors.title ? true : undefined}
                  aria-describedby={fieldErrors.title ? "title-error" : undefined}
                  onChange={(e) => {
                    setValue("title", e.target.value);
                    clearField("title");
                  }}
                  className={`mt-1 ${titleInput}`}
                />
                {fieldErrors.title ? (
                  <p id="title-error" className="mt-1 text-xs font-medium text-rose-600">
                    {fieldErrors.title}
                  </p>
                ) : null}
              </div>

              <TypeFields typeId={typeId} values={values} errors={detailErrs} onChange={setValue} />

              {/* Our task's Description box below the fields: bigger canvas,
                  our label styling, inline message and the typed text kept. */}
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
                {bodyFieldLabel ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Optional for this type — if you leave this empty, your {bodyFieldLabel} above is used as the description.
                  </p>
                ) : null}
                {/* The character count belongs to the Description box, not to
                    a row of its own — the old Tags row is gone for good. */}
                <p className="mt-1 text-right text-xs text-slate-500">{body.length}/5000</p>
              </div>
            </div>
          ) : null}

          {/* PST-03 uploads take the real server post id from the PST-05 draft
              response; files picked before the first save start on it. */}
          <AttachmentUploader postId={draft?.id ?? null} />

          {/* Milestone-2's Tags box, back below the attachments. PST-05 has no
              tags column, so the tags ride inside the draft's `details`
              (comma-joined, parsed the way the old box parsed them) instead
              of being collected and dropped. */}
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
            <label htmlFor="post-tags" className="shrink-0 text-[10px] font-bold uppercase text-slate-500">
              Tags
            </label>
            <input
              id="post-tags"
              value={tags}
              onChange={(e) => {
                setTags(e.target.value);
                setError(null);
              }}
              placeholder="robotics, iot, agriculture"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-xs text-slate-900 outline-none placeholder:text-slate-400 focus:ring-0"
            />
          </div>

          </div>

          {/* Our task's footer: the check strip first, then the visible
              reason and two separate actions — Publish (outlined, and
              aria-disabled with its reason whenever publishing is closed) and
              Save draft — wired to the real PST-05 routes. */}
          <footer className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
            {error ? <p role="alert" className="mb-2 text-sm font-medium text-rose-600">{error}</p> : null}
            <CreditCheckNote status={creditState.status} message={'message' in creditState ? creditState.message : undefined} />
            <CreditNote state={credit} />
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p role="note" className="text-xs text-slate-500" id="publish-reason">
                {publishReason}
              </p>
              <div className="flex shrink-0 items-center gap-2 [&>*]:flex-1 [&>*]:justify-center sm:[&>*]:flex-none">
                <button
                  type="button"
                  id="publish-button"
                  aria-disabled={publishBlocked || publishing || saving}
                  aria-describedby="publish-reason"
                  onClick={attemptPublish}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-white"
                >
                  {publishing ? 'Publishing…' : 'Publish'}
                </button>
                <button
                  type="button"
                  aria-disabled={saving || publishing}
                  onClick={submit}
                  className="inline-flex min-h-[40px] cursor-pointer items-center rounded-xl bg-gradient-to-r from-[#FF9933] to-amber-600 px-6 text-sm font-bold text-white shadow-md transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                >
                  {saving ? 'Saving…' : 'Save draft'}
                </button>
              </div>
            </div>
          </footer>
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
