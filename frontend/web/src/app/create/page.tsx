"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import AppShell from "@/shared/layout/AppShell";
import { CreateRouteSkeleton, PostFormSkeleton, PostTypesSkeleton } from "@/shared/layout/PageSkeletons";
import AttachmentUploader from "@/features/post/components/create/AttachmentUploader";
import type { PostAttachment } from "@/features/post/api/post-attachments";
import PostImagesUploader from "@/features/post/components/create/PostImagesUploader";
import { Icon } from "@/features/landing/icons";
import { getErrorMessage } from "@/shared/api-client/client";
import {
  createDraft,
  draftFailure,
  publishDraft,
  updateDraft,
  type ServerPost,
} from "@/features/post/api/drafts";
import { fetchPostCatalog } from "@/features/post/api/posts";
import type { PostCatalog } from "@shared/types/posts";
// The resume path (?draft=<id>) reads the draft through the S5-frontend
// client; our own save/publish calls stay in @/lib/api/posts.
import { getPost } from "@/features/post/api";
import Glyph from "@/shared/ui/Glyph";
import { ICON } from "@/shared/ui/icons";
import { hasInAppHistory } from "@/shared/ui/inAppHistory";
import { fetchCreditState, topUpRoute, type CreditState } from "@/features/wallet/credits";
import { parseTags } from "@/features/post/drafts";
import {
  bodyFieldFor,
  descriptionText,
  formForType,
  iconForType,
  sortCatalogTypes,
  typesForAccount,
  validateDraft,
  validatePublish,
  type ComposerField,
  type FieldErrors,
} from "@/features/post/post-form";
import {
  detailErrors,
  detailsFromValues,
  IP_CONSENT_KEY,
  IP_CONSENT_TEXT,
  IP_CONSENT_VERSION,
  IP_INDEPENDENCE_NOTICE,
  IP_SUGGESTS_NDA,
  isNdaGatedDetails,
  isPatented as recordIsPatented,
  parsePersonEntries,
  PATENT_DETAIL_FIELDS,
  PROJECT_TYPE_IDS,
  type DetailErrors,
} from "@/features/post/post-schema";
import { showsWorkspace } from "@/features/post/workspace";
import {
  READINESS_ANSWER_LABEL,
  READINESS_ANSWERS,
  PATENT_READINESS_POINTS,
  patentReadinessDetail,
  patentReadinessFromDetails,
  patentReadinessOf,
  readinessAnswerKey,
  readinessProblem,
  scorePatentReadiness,
} from "@/features/post/patent-readiness";
import { autofillFromText, HUB_KEYS, type HubKey } from "@/features/post/autofill/autofill";
import { fieldsForAutofill } from "@/features/post/autofill/fields";
import { summaryCategoryOf } from "@/shared/pdf/summary";
import TypeFields from "@/features/post/components/create/TypeFields";
import NotifyStudentsPanel, { notifyPayload, type NotifyChoice } from "@/features/post/components/create/NotifyStudentsPanel";
import AudienceChoice, { type PostAudience } from "@/features/post/components/create/AudienceChoice";

/** The Code & Document Hub inputs, in the order the form shows them. */
const HUB_LINKS: readonly { key: HubKey; label: string; placeholder: string }[] = [
  { key: "documentPdfUrl", label: "Research document (PDF link)", placeholder: "https://…/report.pdf" },
  { key: "githubRepoUrl", label: "GitHub repository", placeholder: "https://github.com/your-team/project" },
  { key: "googleDriveUrl", label: "Google Drive folder", placeholder: "https://drive.google.com/drive/folders/…" },
  { key: "demoVideoUrl", label: "Demo video", placeholder: "YouTube, Vimeo, Google Drive or .mp4 link" },
];

const HUB_LABEL: Record<HubKey, string> = {
  documentPdfUrl: "Research document",
  githubRepoUrl: "GitHub repository",
  googleDriveUrl: "Google Drive folder",
  demoVideoUrl: "Demo video",
};

const isHttpUrl = (v: string) => /^https?:\/\/\S+$/i.test(v);

/**
 * What the last attachment filled in: the field labels it filled, the ones it
 * left alone because they were already typed, and what Undo puts back.
 */
type DocNote =
  | {
      kind: "filled";
      fileName: string;
      filled: string[];
      kept: string[];
      undo: { typeId: string; values: Record<string, string>; tags: string | null };
    }
  | { kind: "nothing"; fileName: string; kept: string[] };

/**
 * Create post as a two-step wizard inside milestone-2's dialog chrome.
 *
 * Step 1 (Selection): one card per post domain — the domain title on the
 * left, that domain's post types as pills on the right, inside the same box.
 * No post inputs are shown here. Picking a pill selects the type and moves
 * straight to step 2.
 *
 * Step 2 (Details): a "← Back" header to change the type, then all fields for
 * the post in one clean, non-congested view (title, type fields, description,
 * tags, optional collapsible media/hub sections, and conditional patent/NDA
 * agreement only when applicable).
 *
 * The pills come from the PST-02 catalog (never a second hardcoded list).
 * Drafts and publishing talk to the real PST-05 routes — create, edit with the
 * loaded version, publish spending one credit.
 *
 * Credits: the "out of credits" warning and the disabled Publish button depend
 * on one rule only — the balance is known and strictly below 1. Any other
 * refusal is left to the server at publish time (402 is handled below).
 *
 * Fonts follow the team convention: Inter everywhere by default, Outfit only
 * via the `font-heading` class on headings — no font-family in styles here.
 */

const TITLE_MAX = 120;

type Step = 1 | 2;

/**
 * The balance as a number, or null when it is not known. The pre-flight
 * balance is summed in SQL and can arrive as a string ("4"), so it is coerced
 * instead of compared with `=== 0`.
 */
function toBalance(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The balance from a credit check, or null while loading / on failure. */
function balanceOf(state: CreditState): number | null {
  return state.status === "ready" ? toBalance(state.summary.balance) : null;
}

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
        Could not check your credits — we could not reach the server right now.
      </p>
    );
  }
  if (status === "error") {
    return (
      <p role="note" aria-label="Credits" className="mb-2 text-xs font-medium text-slate-500">
        {message ? `Could not check your credits. ${message}` : "Could not check your credits."}
      </p>
    );
  }
  return null;
}

/** The out-of-credits warning: shown only when the balance is below 1. */
function CreditNote({ outOfCredits }: { outOfCredits: boolean }) {
  if (!outOfCredits) return null;
  const route = topUpRoute();
  return (
    <div
      role="note"
      aria-label="Credits"
      className="mb-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-[#92400E]"
    >
      <p className="font-semibold">You are out of credits</p>
      <p className="hidden sm:block">
        Looking through post types and saving drafts is free. Publishing needs a credit — top up to publish.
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
const DOMAIN_TONE: Record<
  string,
  { box: string; iconWrap: string; pillIcon: string; pillHover: string; ring: string; icon: string }
> = {
  academic_research: {
    box: "border border-indigo-200 bg-indigo-100/85 text-indigo-950",
    iconWrap: "bg-indigo-600 text-white shadow-sm ring-1 ring-indigo-700/20",
    pillIcon: "bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80 group-hover:bg-indigo-600 group-hover:text-white group-hover:ring-indigo-600",
    pillHover: "hover:border-indigo-400 hover:bg-indigo-50/70 hover:text-indigo-950",
    ring: "border-indigo-500",
    icon: ICON.academic,
  },
  ventures_innovation: {
    box: "border border-emerald-200 bg-emerald-100/85 text-emerald-950",
    iconWrap: "bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-700/20",
    pillIcon: "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200/80 group-hover:bg-emerald-600 group-hover:text-white group-hover:ring-emerald-600",
    pillHover: "hover:border-emerald-400 hover:bg-emerald-50/70 hover:text-emerald-950",
    ring: "border-emerald-500",
    icon: ICON.bulb,
  },
  talent_opportunities: {
    box: "border border-amber-200 bg-amber-100/90 text-amber-950",
    iconWrap: "bg-amber-500 text-white shadow-sm ring-1 ring-amber-600/20",
    pillIcon: "bg-amber-50 text-amber-600 ring-1 ring-amber-200/80 group-hover:bg-amber-500 group-hover:text-white group-hover:ring-amber-500",
    pillHover: "hover:border-amber-400 hover:bg-amber-50/70 hover:text-amber-950",
    ring: "border-amber-500",
    icon: ICON.briefcase,
  },
  ecosystem_enablement: {
    box: "border border-violet-200 bg-violet-100/85 text-violet-950",
    iconWrap: "bg-violet-600 text-white shadow-sm ring-1 ring-violet-700/20",
    pillIcon: "bg-violet-50 text-violet-600 ring-1 ring-violet-200/80 group-hover:bg-violet-600 group-hover:text-white group-hover:ring-violet-600",
    pillHover: "hover:border-violet-400 hover:bg-violet-50/70 hover:text-violet-950",
    ring: "border-violet-500",
    icon: ICON.network,
  },
};

/** A domain the tone table does not know still renders, in neutral slate. */
const FALLBACK_TONE = {
  box: "border border-slate-200 bg-slate-100 text-slate-900",
  iconWrap: "bg-slate-700 text-white shadow-sm",
  pillIcon: "bg-slate-100 text-slate-600 ring-1 ring-slate-200 group-hover:bg-slate-700 group-hover:text-white",
  pillHover: "hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900",
  ring: "border-slate-500",
  icon: ICON.network,
};

function toneFor(domainId: string | undefined) {
  return (domainId && DOMAIN_TONE[domainId]) || FALLBACK_TONE;
}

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
  // A resumed draft already has a type, so it opens straight on the form.
  const [step, setStep] = useState<Step>(draftParam ? 2 : 1);
  const [typeId, setTypeId] = useState("");
  // True while `?draft=<id>` is being opened: the form is filled in one shot
  // and neither action may run against a half-loaded draft.
  const [loadingDraft, setLoadingDraft] = useState(Boolean(draftParam));
  // Values are kept per type: switching types swaps the visible fields, and
  // every type keeps whatever was typed into it — nothing is discarded and
  // nothing leaks from one type into another.
  const [valuesByType, setValuesByType] = useState<Record<string, Record<string, string>>>({});
  // Clean images on the draft, offered as the public preview.
  const [uploadedImages, setUploadedImages] = useState<PostAttachment[]>([]);
  // The chosen preview, and the one the loaded draft already had: when that
  // one is cleared, the save must send "" (the API keeps keys a save omits).
  const [publicPreviewId, setPublicPreviewId] = useState<string>("");
  const [savedPreviewId, setSavedPreviewId] = useState<string>("");
  // Stable, so the uploader's effect runs when its files change, not on every render.
  const handleAttachmentsChange = useCallback((attachments: PostAttachment[]) => {
    setUploadedImages(attachments.filter((a) => /^image\//i.test(a.contentType) && a.scanStatus === "clean"));
  }, []);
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
  // "Notify my students" (institutions): null = the type's default, on for an announcement.
  const [notifyOn, setNotifyOn] = useState<boolean | null>(null);
  const [notifyTypes, setNotifyTypes] = useState<NotifyChoice["types"]>([]);
  // Institutions: Public, or Institution-only (members and confirmed students).
  const [audience, setAudience] = useState<PostAudience>("public");
  const [draft, setDraft] = useState<DraftRef | null>(null);
  // True while the form holds the author's PUBLISHED post (?draft=<id> of a
  // live post): it is edited in place — saving sends the changes live, and the
  // footer offers "Save changes" instead of Publish, so no credit is spent.
  const [editingPublished, setEditingPublished] = useState(false);
  const [catalogState, setCatalogState] = useState<CatalogState>({ status: "loading" });
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const [docNote, setDocNote] = useState<DocNote | null>(null);
  // Hub links that are not http(s), by key, shown under each input.
  const [hubErrs, setHubErrs] = useState<Partial<Record<HubKey, string>>>({});
  // The publish-time nudge for the patent readiness check, shown in its own
  // card so the author sees exactly what is missing.
  const [readinessErr, setReadinessErr] = useState<string | null>(null);
  // The owner consent box of an NDA-gated post, when Publish found it unticked.
  const [consentErr, setConsentErr] = useState<string | null>(null);
  const [imagesOpen, setImagesOpen] = useState(false);
  const [hubOpen, setHubOpen] = useState(false);
  const mounted = useRef(true);
  const scrollArea = useRef<HTMLDivElement>(null);
  const editMode = Boolean(draftParam);
  const snapshotRef = useRef("");
  const loadedForDirtyRef = useRef(!editMode);
  const snapshotOf = (state: { valuesByType: Record<string, Record<string, string>>; tags: string; notifyOn: boolean | null; notifyTypes: NotifyChoice["types"]; audience: PostAudience; typeId: string }) =>
    JSON.stringify(state);
  const formStateRef = useRef({ valuesByType, tags, notifyOn, notifyTypes, audience, typeId });
  formStateRef.current = { valuesByType, tags, notifyOn, notifyTypes, audience, typeId };
  const isDirty = () => editMode && loadedForDirtyRef.current && snapshotRef.current !== snapshotOf(formStateRef.current);

  // The account the credit check just reported. The composer always posts as
  // the session's own account, so an organisation/institution session gets
  // the org top bar and comes back to the org workspace instead of the
  // person's feed. Until that check answers — or if it cannot — the person's
  // routes stand, exactly as before organisation posting opened.
  const accountType = creditState.status === "ready" ? creditState.summary.accountType : "individual";
  const orgPosting = accountType === "organization" || accountType === "institution";
  const homeRoute = "/feed";

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Each step starts at the top of the scroll area.
  useEffect(() => {
    if (scrollArea.current) scrollArea.current.scrollTop = 0;
  }, [step]);

  // Capture the loaded edit state so Back/Close can confirm unsaved changes.
  useEffect(() => {
    if (editMode && !loadingDraft && !loadedForDirtyRef.current && draft) {
      snapshotRef.current = snapshotOf(formStateRef.current);
      loadedForDirtyRef.current = true;
    }
  }, [editMode, loadingDraft, draft]);

  // The balance in the header: read on open, and again whenever the person
  // comes back to this tab (a top-up in the wallet tab shows at once).
  useEffect(() => {
    let alive = true;
    const refresh = () => {
      if (document.visibilityState === "visible") {
        fetchCreditState().then((s) => alive && setCreditState(s));
      }
    };
    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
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
        // A published post opens the same way for its author (Edit Project on
        // the feed card): the form fills in, and saving sends the changes live.
        setEditingPublished(post.status === "published");
        setAudience((post as { audience?: string }).audience === "institution" ? "institution" : "public");
        const details = (post.details ?? {}) as Record<string, unknown>;
        const savedPreview =
          typeof details.publicPreviewAttachmentId === "string" ? details.publicPreviewAttachmentId : "";
        setPublicPreviewId(savedPreview);
        setSavedPreviewId(savedPreview);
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
        // The ten-point check travelled as one JSON string; put each answer
        // back under the field key its radio group reads.
        for (const [key, answer] of Object.entries(patentReadinessFromDetails(details))) {
          if (answer) flat[`patentReadiness.${key}`] = answer;
        }
        delete flat.patentReadiness;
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
        setTypeId(post.postType);
        setDraft({ id: post.id, version: post.version });
        setStep(2);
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
        // Nothing to edit: in edit mode stay off the type picker; otherwise start again.
        if (!editMode) setStep(1);
      })
      .finally(() => {
        if (alive) setLoadingDraft(false);
      });
    return () => {
      alive = false;
    };
  }, [draftParam, editMode]);

  // The catalog is public (PST-02) and always fetched, never duplicated in
  // the UI; a failure shows the reason with a retry instead of a stale list.
  // Nothing is preselected: the person picks a type in step 1.
  useEffect(() => {
    let alive = true;
    setCatalogState({ status: "loading" });
    fetchPostCatalog()
      .then((catalog) => {
        if (!alive) return;
        setCatalogState({ status: "ready", catalog });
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
  // An announcement is for institutions only; others never see it (the server refuses it too).
  const sortedTypes = ready ? typesForAccount(sortCatalogTypes(ready.types), accountType) : [];
  const selectedType = sortedTypes.find((t) => t.id === typeId) ?? null;
  const domains = ready?.domains ?? [];
  const formCfg = formForType(typeId);
  const orderedFields = formCfg.fields;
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
  // Patent status belongs to projects, research and startups only.
  const category = typeId ? summaryCategoryOf(typeId) : null;
  const showPatent = category === "research" || category === "venture";
  // When the chosen IP status is "Patented", collect the structured patent
  // record (application number, grant date, title, patent number, status).
  // IP protection "Patented" collects the structured patent record.
  const patented = recordIsPatented(values);
  // "Patent pending" asks the ten disclosure points before the post goes out;
  // the answers are scored and can advise an open-source post instead.
  const readyForPatent = showPatent && (values.ipProtection ?? "").trim() === "PATENT_PENDING";
  const readiness = patentReadinessOf(values);
  const readinessScore = scorePatentReadiness(readiness);
  // Content access "NDA required" puts the post behind the NDA, and its owner
  // must confirm ownership and consent to publishing before it goes out (the
  // server refuses it otherwise). A draft can be saved unticked.
  const ndaGated =
    showPatent &&
    Boolean((values.accessPolicy ?? "").trim()) &&
    isNdaGatedDetails(values);
  const ipConsent = values[IP_CONSENT_KEY] === IP_CONSENT_VERSION;

  /** The consent box, when publishing (or saving a live) gated post without it. */
  function consentProblem(): string | null {
    if (!ndaGated || ipConsent) return null;
    setConsentErr("Tick the box to confirm you own or represent this invention.");
    setTimeout(() => document.getElementById("ip-consent")?.focus(), 0);
    return "Confirm that you own or represent this invention and consent to publishing its details.";
  }

  function setValue(key: string, value: string) {
    setValuesByType((previous) => {
      const current = previous[typeId] ?? {};
      const next = { ...current, [key]: value };
      // Patent pending, Patented and Trade secret usually go behind an NDA:
      // suggest it when access has not been chosen yet. The author can still
      // pick Public; nothing is forced.
      if (key === "ipProtection" && IP_SUGGESTS_NDA.has(value) && !(current.accessPolicy ?? "").trim()) {
        next.accessPolicy = "NDA_REQUIRED";
      } else if (key === "ipProtection" && !IP_SUGGESTS_NDA.has(value) && current.accessPolicy === "NDA_REQUIRED") {
        next.accessPolicy = "PUBLIC";
      }
      return { ...previous, [typeId]: next };
    });
    setDetailErrs((previous) => {
      if (!previous[key]) return previous;
      const rest = { ...previous };
      delete rest[key];
      return rest;
    });
    // Editing the type's own long-form field also resolves the shared
    // description rule, so its stale message disappears as soon as they type.
    if (bodyField && key === bodyField) clearField("description");
    if (key === "ipProtection" || key.startsWith("patentReadiness.")) setReadinessErr(null);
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

  /**
   * An attachment's text fills the form: title, Description (sectioned for
   * this type's domain), the type's own fields, tags and the hub links /
   * patent status. Only EMPTY inputs are filled — anything already typed is
   * kept and listed — and every filled value stays editable. Undo clears
   * exactly what was filled, as long as it has not been edited since.
   */
  function handleDocumentText(extractedText: string, fileName: string) {
    if (!typeId) return;
    const fields = fieldsForAutofill(typeId);
    const found = autofillFromText(extractedText, typeId, fields);
    const current = valuesByType[typeId] ?? {};
    const next: Record<string, string> = {};
    const filled: string[] = [];
    const kept: string[] = [];

    const offer = (key: string, label: string, value: string | undefined, personMode?: "single" | "list") => {
      if (!value) return;
      const have = (current[key] ?? "").trim();
      const emptyPeople = personMode && have.startsWith("[") && parsePersonEntries(have).length === 0;
      if (have && !emptyPeople) {
        if (have !== value) kept.push(label);
        return;
      }
      next[key] = value;
      filled.push(label);
    };

    offer("title", formCfg.titleLabel || "Title", found.title);
    for (const field of fields) offer(field.key, field.label, found.fields[field.key], field.personMode);
    offer("body", "Description", found.body);
    if (hasHub) for (const key of HUB_KEYS) offer(key, HUB_LABEL[key], found.hub[key]);
    const foundTags = found.tags.join(", ");
    const fillTags = foundTags !== "" && tags.trim() === "";
    if (fillTags) filled.push("Tags");
    else if (foundTags && tags.trim() !== foundTags) kept.push("Tags");

    if (filled.length === 0) {
      setDocNote({ kind: "nothing", fileName, kept });
      return;
    }
    setValuesByType((previous) => ({ ...previous, [typeId]: { ...previous[typeId], ...next } }));
    if (fillTags) setTags(foundTags);
    setDetailErrs((previous) => {
      const rest = { ...previous };
      for (const key of Object.keys(next)) delete rest[key];
      return rest;
    });
    if (next.title) clearField("title");
    if (next.body) clearField("description");
    setDocNote({
      kind: "filled",
      fileName,
      filled,
      kept,
      undo: { typeId, values: next, tags: fillTags ? foundTags : null },
    });
  }

  function undoAutofill() {
    if (docNote?.kind !== "filled") return;
    const { typeId: undoType, values: filledValues, tags: filledTags } = docNote.undo;
    setValuesByType((previous) => {
      const row = { ...previous[undoType] };
      for (const [key, value] of Object.entries(filledValues)) {
        if (row[key] === value) row[key] = "";
      }
      return { ...previous, [undoType]: row };
    });
    if (filledTags !== null && tags === filledTags) setTags("");
    setDocNote(null);
  }

  /** Hub links that were typed but are not http(s) links; null when all are fine. */
  function hubLinkProblem(): string | null {
    const errs: Partial<Record<HubKey, string>> = {};
    for (const { key, label } of hasHub ? HUB_LINKS : []) {
      const v = (values[key] ?? "").trim();
      if (v && !isHttpUrl(v)) errs[key] = `${label} must be a full link starting with https://`;
    }
    setHubErrs(errs);
    const bad = HUB_LINKS.filter((l) => errs[l.key]).map((l) => l.label);
    return bad.length ? `Fix these links before saving: ${bad.join(", ")}.` : null;
  }

  /** Required patent-record fields when this post is marked Patented. */
  function patentProblem(): string | null {
    if (!showPatent || !patented) return null;
    const missing = PATENT_DETAIL_FIELDS.filter((f) => f.required && !(values[f.key] ?? "").trim());
    if (missing.length === 0) return null;
    setDetailErrs((previous) => {
      const next = { ...previous };
      for (const field of missing) next[field.key] = "Required for a patented post.";
      return next;
    });
    return `Add the patent details before saving: ${missing.map((f) => f.label).join(", ")}.`;
  }

  /** Step 1 → step 2: a pill picks the type and opens its form at once. */
  function chooseType(id: string) {
    selectType(id);
    setStep(2);
  }

  /** Leave the editor (edit mode) or step back through the wizard (create mode). */
  function leaveEditor() {
    if (saving || publishing) return;
    if (isDirty() && !window.confirm("Discard changes?")) return;
    setError(null);
    if (hasInAppHistory()) {
      router.back();
      return;
    }
    const fallback = editingPublished && draftParam ? `/post/${draftParam}` : "/feed";
    router.push(fallback);
  }

  /** Walk back to step 1 (or leave editor in edit mode); everything typed is kept per type. */
  function goBack() {
    if (saving || publishing) return;
    if (editMode && step === 2) {
      leaveEditor();
      return;
    }
    setError(null);
    setStep(1);
  }

  /** This type's own fields as the draft's `details`: only the ones filled in, plus the tags. */
  function detailsFor(): Record<string, string> {
    const hub: Record<string, string> = {};
    // Only types with a Code & Document Hub save its links.
    for (const key of hasHub ? HUB_KEYS : []) {
      const v = (values[key] ?? "").trim();
      if (v) hub[key] = v;
    }
    const patent: Record<string, string> = {};
    if (showPatent && patented) {
      for (const field of PATENT_DETAIL_FIELDS) {
        const v = (values[field.key] ?? "").trim();
        if (v) patent[field.key] = v;
      }
    }
    // The ten-point check travels with a Ready-for-patent post as one JSON
    // string; a draft with no answers yet carries nothing.
    const readinessJson = readyForPatent ? patentReadinessDetail(readiness) : null;
    return {
      ...detailsFromValues(typeId, values),
      // The Code & Document Hub links and the patent status ride in details too.
      ...hub,
      // Structured patent record for an already-patented post.
      ...patent,
      // What the author could say about the invention, point by point.
      ...(readinessJson ? { patentReadiness: readinessJson } : {}),
      // The owner's consent to publish a gated post: the wording version they ticked.
      ...(ndaGated && ipConsent ? { [IP_CONSENT_KEY]: IP_CONSENT_VERSION } : {}),
      // Public preview image (NDA-safe): the designated attachment id, or ""
      // to clear one the draft already had ("None" chosen).
      ...(publicPreviewId || savedPreviewId ? { publicPreviewAttachmentId: publicPreviewId } : {}),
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
      // Only an institution chooses who may read it; everyone else stays public.
      ...(accountType === "institution" ? { audience } : {}),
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
      return "Could not save the draft because we could not reach the server. Your text is kept below.";
    }
    return `Could not save the draft. ${info.message}`;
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
        const detailMissing: Record<string, string> = {};
        for (const m of missing) {
          const field = formCfg.fields.find((f) => f.key === m);
          if (field) detailMissing[m] = `${field.label} is required.`;
        }
        if (Object.keys(detailMissing).length > 0) {
          setDetailErrs((previous) => ({ ...previous, ...detailMissing }));
          focusMissingField(Object.keys(detailMissing));
        }
        const labels = missing.map((m) => (m === "body" ? "description" : formCfg.fields.find((f) => f.key === m)?.label ?? m));
        return `Add the required fields: ${labels.join(", ")}.`;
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

  function focusMissingField(missingKeys: string[]) {
    if (missingKeys.length === 0) return;
    const orderedKeys = orderedFields.map((f) => f.key);
    const firstKey = orderedKeys.find((k) => missingKeys.includes(k)) ?? missingKeys[0];
    setStep(2);
    setTimeout(() => {
      const el =
        document.getElementById(`detail-${firstKey}`) ??
        document.querySelector<HTMLElement>(`[name="${firstKey}"]`);
      if (el) {
        el.scrollIntoView?.({ behavior: "smooth", block: "center" });
        el.focus?.();
      }
    }, 0);
  }

  async function submit() {
    if (saving || publishing || loadingDraft) return;
    if (editingPublished) {
      // A live post keeps the bar it published with: title, description and
      // this type's required fields must stay filled when the changes go out.
      const published = validatePublish({ typeId, title, description: body, details: values });
      setFieldErrors(published.errors);
      if (published.first) return setError(published.first);
      const missing = detailErrors(typeId, values);
      setDetailErrs(missing);
      const missingFields = orderedFields.filter((f) => missing[f.key]);
      if (missingFields.length > 0) {
        focusMissingField(missingFields.map((f) => f.key));
        return setError(`Add the required fields: ${missingFields.map((f) => f.label).join(", ")}.`);
      }
    } else {
      const result = validateDraft({ typeId, title, description: body, details: values });
      setFieldErrors(result.errors);
      if (result.first) return setError(result.first);
    }
    const linkProblem = hubLinkProblem();
    if (linkProblem) return setError(linkProblem);
    const patentErr = patentProblem();
    if (patentErr) return setError(patentErr);
    // A live gated post keeps its owner's consent; a draft may be saved without it.
    const consentErrLive = editingPublished ? consentProblem() : null;
    if (consentErrLive) return setError(consentErrLive);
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

  // The one credit rule for the UI: warn and disable Publish only when the
  // balance is known and strictly below 1. Loading or a failed check never
  // blocks — the server is still the authority when Publish is pressed.
  const balance = balanceOf(creditState);
  const outOfCredits = balance !== null && balance < 1;
  const publishBlocked = outOfCredits;
  const publishReason = outOfCredits
    ? "You are out of credits — publishing needs a credit."
    : balance !== null
      ? `You have ${balance} ${balance === 1 ? "credit" : "credits"}. Publishing spends one; saving drafts is free.`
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
    const missingFields = orderedFields.filter((f) => missing[f.key]);
    if (missingFields.length > 0) {
      focusMissingField(missingFields.map((f) => f.key));
      return setError(`Add the required fields: ${missingFields.map((f) => f.label).join(", ")}.`);
    }
    const linkProblem = hubLinkProblem();
    if (linkProblem) return setError(linkProblem);
    const patentErr = patentProblem();
    if (patentErr) return setError(patentErr);
    const readinessMiss = readyForPatent ? readinessProblem(readiness) : null;
    if (readinessMiss) {
      setReadinessErr(readinessMiss);
      return setError(readinessMiss);
    }
    setReadinessErr(null);
    const consentMiss = consentProblem();
    if (consentMiss) return setError(consentMiss);
    if (publishBlocked) {
      setError("No credits left to publish. Top up and try again.");
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      // 1) Fresh check: the balance comes from the server, not from the
      //    number seen when the page opened.
      const fresh = await fetchCreditState();
      if (!mounted.current) return;
      setCreditState(fresh);
      if (fresh.status === 'expired') {
        setError("Your session has ended. Sign in again and try again.");
        return;
      }
      if (fresh.status === 'unreachable') {
        setError("Could not check your credits because we could not reach the server. Nothing was published; your text is kept below.");
        return;
      }
      if (fresh.status === 'error') {
        setError(`Could not check your credits. ${fresh.message} Nothing was published; your text is kept below.`);
        return;
      }
      if (fresh.status !== 'ready') {
        setError("The credit check did not answer clearly, so nothing was published. Your text is kept below.");
        return;
      }
      // Only a balance below 1 stops the publish here. Anything else the
      // server objects to comes back from publishDraft (402/409/422) below.
      const freshBalance = toBalance(fresh.summary.balance);
      if (freshBalance !== null && freshBalance < 1) {
        setError("No credits left to publish. Top up and try again. Your text is safe.");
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
          // "Notify my students" travels only when an institution turned it on.
          const notify = accountType === "institution" ? notifyPayload(notifyChoice) : undefined;
          await (notify ? publishDraft(post.id, notify) : publishDraft(post.id));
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

  // Unified form input styling matching TypeFields for a minimal, cohesive Step 2.
  const titleInput =
    "w-full rounded-xl border border-slate-300/80 bg-[#F8FAFC] px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/15";
  const labelCls = "block text-[13px] font-semibold text-ink";
  const selectedTone = toneFor(selectedType?.domain);
  const notifyChoice: NotifyChoice = { enabled: notifyOn ?? typeId === "announcement", types: notifyTypes };
  const filledHubCount = HUB_KEYS.filter((k) => Boolean((values[k] ?? "").trim())).length;
  const hasHubErr = HUB_KEYS.some((k) => Boolean(hubErrs[k]));
  const showHubBody = hubOpen || hasHubErr || filledHubCount > 0;
  // The Code & Document Hub belongs to project and startup posts only (workspace.ts).
  const hasHub = Boolean(selectedType) && showsWorkspace(typeId);
  const showImagesBody = imagesOpen || uploadedImages.length > 0;

  return (
    <AppShell
      variant={orgPosting ? "org" : "person"}
      credits={balance}
    >
      {/* milestone-2's dialog chrome: the composer sits on a fixed overlay. */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-white sm:bg-slate-900/60 sm:p-4 sm:backdrop-blur-sm">
        <section
          aria-labelledby="create-heading"
          className="flex h-full w-full min-w-0 max-w-5xl flex-col overflow-hidden bg-white sm:h-auto sm:max-h-[92dvh] sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-2xl"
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
                {editMode ? "Edit post" : "Create a Post"}
              </h1>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {/* The wallet's credit balance, live: re-read on focus and after a refused publish. */}
              <span
                role="status"
                aria-live="polite"
                title="Publishing a post spends one credit"
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-bold tabular-nums ${
                  outOfCredits ? "border-rose-200 bg-rose-50 text-rose-700" : "border-amber-200 bg-amber-50 text-[#92400E]"
                }`}
              >
                Wallet Token: <span aria-hidden="true">🪙</span>{" "}
                {balance !== null ? balance : creditState.status === "loading" ? "…" : "—"}
              </span>
              {editMode ? (
                <button
                  type="button"
                  onClick={leaveEditor}
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              ) : (
                <Link
                  href={homeRoute}
                  aria-label="Close"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </Link>
              )}
            </div>
          </div>
          <div
            ref={scrollArea}
            className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-4 [scrollbar-width:none] sm:px-6 [&::-webkit-scrollbar]:hidden"
          >
          {step === 1 ? (
            /* ---------- Step 1: Selection — no post inputs here ---------- */
            <section aria-labelledby="post-type-heading" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <h2 id="post-type-heading" className="font-heading text-xs font-bold uppercase tracking-wider text-slate-500">
                    Post type
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-500">
                    Step 1 of 2 · Pick a post type.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF9933]" aria-hidden="true" />
                  Step 1 of 2
                </span>
              </div>

              {error ? (
                <p role="alert" className="text-sm font-medium text-rose-600">
                  {error}
                </p>
              ) : null}

              {catalogState.status === "loading" ? (
                <PostTypesSkeleton />
              ) : catalogState.status === "error" ? (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-4 text-sm text-rose-700">
                  <p>Could not load the post types. {catalogState.message}</p>
                  <button
                    type="button"
                    onClick={() => setCatalogAttempt((n) => n + 1)}
                    className="mt-2 inline-flex min-h-[32px] cursor-pointer items-center rounded-lg border border-rose-300 bg-white px-3 text-xs font-bold text-rose-700 hover:bg-rose-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                  >
                    Try again
                  </button>
                </div>
              ) : (
                /* One box per domain: its title on the left, its post types
                   as pills on the right, both inside the same card. */
                <div className="space-y-3">
                  {domains.map((d) => {
                    const tone = toneFor(d.id);
                    const types = sortedTypes.filter((t) => t.domain === d.id);
                    if (types.length === 0) return null;
                    return (
                      <div
                        key={d.id}
                        role="group"
                        aria-labelledby={`domain-${d.id}`}
                        className="flex flex-col gap-3.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-sm transition-all duration-150 hover:border-slate-300 hover:shadow-md sm:flex-row sm:items-stretch"
                      >
                        <div className={`flex shrink-0 items-center gap-3 rounded-xl px-4 py-3.5 sm:w-56 ${tone.box}`}>
                          <span
                            aria-hidden="true"
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.iconWrap}`}
                          >
                            <Glyph d={tone.icon} className="h-5 w-5" />
                          </span>
                          <h3 id={`domain-${d.id}`} className="font-heading text-sm font-bold leading-5">
                            {d.label}
                          </h3>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-wrap content-center gap-2">
                          {types.map((t) => {
                            const selected = typeId === t.id;
                            return (
                              <button
                                key={t.id}
                                type="button"
                                aria-pressed={selected}
                                onClick={() => chooseType(t.id)}
                                className={`group inline-flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-all duration-150 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 ${
                                  selected
                                    ? "border-slate-900 bg-slate-900 text-white shadow-sm"
                                    : `border-slate-200 bg-white text-slate-800 shadow-xs ${tone.pillHover}`
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg transition-colors ${
                                    selected
                                      ? "bg-white/15 text-white"
                                      : tone.pillIcon
                                  }`}
                                >
                                  <Icon name={iconForType(t.id)} className="h-3.5 w-3.5" />
                                </span>
                                <span>{t.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {fieldErrors.type ? (
                <p id="type-error" className="text-xs font-medium text-rose-600">
                  {fieldErrors.type}
                </p>
              ) : null}
            </section>
          ) : null}

          {/* ---------- Step 2: All post details in one minimal, structured view ----------
              Kept mounted (only hidden) while on step 1, so files already
              picked in the uploader and typed tags survive a trip back. */}
          <div className={step === 1 ? "hidden" : "space-y-4"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={goBack}
                  aria-disabled={saving || publishing}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-xs transition-all hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 active:scale-[0.98] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M19 12H5M12 19l-7-7 7-7" />
                  </svg>
                  <span>Back</span>
                </button>
                <span className="text-xs font-medium text-slate-500">
                  {loadingDraft
                    ? "Opening draft…"
                    : draft
                      ? editingPublished
                        ? "Editing published post. Changes go live when you save."
                        : "Editing draft."
                      : "Step 2 of 2 · Post details"}
                </span>
              </div>
              {selectedType ? (
                <span className={`inline-flex min-w-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${selectedTone.box}`}>
                  <Icon name={iconForType(selectedType.id)} className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{selectedType.label}</span>
                </span>
              ) : null}
            </div>

            {accountType === "institution" ? (
              <AudienceChoice value={audience} onChange={setAudience} disabled={saving || publishing} />
            ) : null}

            {typeId === "announcement" ? (
              <div role="note" className="flex items-start gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3.5 py-2.5 text-xs text-violet-900">
                <Icon name="megaphone" className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  <span className="font-bold">Official communication from your institution.</span> It shows in the feed
                  with an Announcement badge. Students you choose to notify also see it as a banner when they next
                  open IIHub.
                </p>
              </div>
            ) : null}

            {docNote ? (
              <div
                role="status"
                className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                  docNote.kind === "filled"
                    ? "border-indigo-100 bg-indigo-50 text-indigo-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0">
                    {docNote.kind === "filled" ? (
                      <>
                        <strong className="font-bold">Filled from {docNote.fileName}:</strong> {docNote.filled.join(", ")}. Check them below.
                      </>
                    ) : (
                      <>Nothing to fill from {docNote.fileName}.</>
                    )}
                  </p>
                  <span className="flex shrink-0 items-center gap-1">
                    {docNote.kind === "filled" ? (
                      <button
                        type="button"
                        onClick={undoAutofill}
                        className="inline-flex min-h-[28px] cursor-pointer items-center rounded-lg border border-indigo-200 bg-white px-2.5 font-bold text-indigo-700 hover:bg-indigo-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                      >
                        Undo
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setDocNote(null)}
                      className="inline-flex min-h-[28px] cursor-pointer items-center rounded-lg px-2 font-semibold text-slate-500 hover:bg-white hover:text-slate-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                    >
                      Dismiss
                    </button>
                  </span>
                </div>
                {docNote.kept.length > 0 ? (
                  <p className="mt-1 text-xs text-slate-500">
                    Kept: {docNote.kept.join(", ")}.
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Primary unified form card: Title, all type-specific fields, Description, and Tags. */}
            {selectedType ? (
              <div className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
                <TypeFields
                  typeId={typeId}
                  values={values}
                  errors={detailErrs}
                  onChange={setValue}
                  fields={orderedFields}
                  titleSlot={
                    <div>
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-1">
                          <label htmlFor="post-title" className={labelCls}>
                            {formCfg.titleLabel}
                          </label>
                          <span aria-hidden="true" className="text-xs font-bold text-rose-600">*</span>
                        </div>
                        <span className="text-[11px] tabular-nums text-slate-400">
                          {title.length}/{TITLE_MAX}
                        </span>
                      </div>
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
                        className={`mt-1.5 ${titleInput}`}
                      />
                      {fieldErrors.title ? (
                        <p id="title-error" className="mt-1.5 text-xs font-medium text-rose-600">
                          {fieldErrors.title}
                        </p>
                      ) : null}
                    </div>
                  }
                />

                {/* Description */}
                <div className="border-t border-slate-100 pt-4">
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor="post-body" className={labelCls}>
                      Description
                    </label>
                    <span className="text-[11px] tabular-nums text-slate-400">{body.length}/5000</span>
                  </div>
                  <textarea
                    id="post-body"
                    rows={3}
                    value={body}
                    maxLength={5000}
                    placeholder="What is this post about?"
                    aria-invalid={fieldErrors.description ? true : undefined}
                    aria-describedby={fieldErrors.description ? "description-error" : undefined}
                    onChange={(e) => {
                      setValue("body", e.target.value);
                      clearField("description");
                    }}
                    className={`mt-1.5 resize-none ${titleInput}`}
                  />
                  {fieldErrors.description ? (
                    <p id="description-error" className="mt-1.5 text-xs font-medium text-rose-600">
                      {fieldErrors.description}
                    </p>
                  ) : null}
                  {bodyFieldLabel ? (
                    <p className="mt-1 text-xs text-slate-500">
                      Or leave blank — your {bodyFieldLabel} above becomes the description.
                    </p>
                  ) : null}
                </div>

                {/* Tags */}
                <div className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2.5 focus-within:border-primary focus-within:bg-white focus-within:ring-4 focus-within:ring-primary/15">
                  <label htmlFor="post-tags" className="shrink-0 text-xs font-bold uppercase tracking-wide text-slate-500">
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
                    className="min-w-0 flex-1 border-0 bg-transparent p-0 text-sm text-ink outline-none placeholder:text-muted focus:ring-0"
                  />
                </div>
              </div>
            ) : (
              loadingDraft || catalogState.status === "loading" ? (
                <PostFormSkeleton />
              ) : (
                <p role="status" className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                  This post type is not available. Go back and choose another one.
                </p>
              )
            )}

            {/* Structured patent record — only for an already-patented post in an NDA-eligible category. */}
            {selectedType && showPatent && patented ? (
              <section aria-labelledby="patent-heading" className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
                <div>
                  <h2 id="patent-heading" className="font-heading text-xs font-bold uppercase tracking-wide text-slate-600">
                    Patent record
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Add the details from your patent.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {PATENT_DETAIL_FIELDS.map((field) => (
                    <div key={field.key} className={field.wide ? "min-w-0 sm:col-span-2" : "min-w-0"}>
                      <label htmlFor={`patent-${field.key}`} className={labelCls}>
                        {field.label}{field.required ? " *" : ""}
                      </label>
                      {field.kind === "select" ? (
                        <select
                          id={`patent-${field.key}`}
                          value={values[field.key] ?? ""}
                          onChange={(e) => {
                            setValue(field.key, e.target.value);
                            setDetailErrs((previous) => {
                              if (!previous[field.key]) return previous;
                              const next = { ...previous };
                              delete next[field.key];
                              return next;
                            });
                          }}
                          aria-invalid={detailErrs[field.key] ? true : undefined}
                          className={`mt-1.5 ${titleInput}`}
                        >
                          <option value="">Select…</option>
                          {(field.options as readonly string[] | undefined)?.map((option) => (
                            <option key={option} value={option}>{option}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          id={`patent-${field.key}`}
                          type={field.kind === "date" ? "date" : "text"}
                          value={values[field.key] ?? ""}
                          maxLength={200}
                          placeholder={field.placeholder}
                          onChange={(e) => {
                            setValue(field.key, e.target.value);
                            setDetailErrs((previous) => {
                              if (!previous[field.key]) return previous;
                              const next = { ...previous };
                              delete next[field.key];
                              return next;
                            });
                          }}
                          aria-invalid={detailErrs[field.key] ? true : undefined}
                          className={`mt-1.5 ${titleInput}`}
                        />
                      )}
                      {detailErrs[field.key] ? (
                        <p className="mt-1 text-xs font-medium text-rose-600">{detailErrs[field.key]}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Patent readiness — only when "Patent pending" is chosen on a research/venture post. */}
            {selectedType && readyForPatent ? (
              <section
                aria-labelledby="readiness-heading"
                className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 id="readiness-heading" className="font-heading text-xs font-bold uppercase tracking-wide text-slate-600">
                      Patent readiness check
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      The ten points an invention disclosure form asks for. Answer honestly - a filing needs all of them.
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                      readinessScore.complete
                        ? "border-slate-300 bg-slate-50 text-slate-700"
                        : "border-amber-200 bg-amber-50 text-amber-800"
                    }`}
                  >
                    {readinessScore.complete ? `${readinessScore.score}/${readinessScore.max}` : `${readinessScore.answered}/10 answered`}
                  </span>
                </div>

                <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {PATENT_READINESS_POINTS.map((point) => {
                    const answer = readiness[point.key];
                    return (
                      <li
                        key={point.key}
                        className="flex flex-col gap-2 p-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                      >
                        <div className="flex min-w-0 items-start gap-2">
                          <span className="mt-0.5 shrink-0 text-xs font-bold tabular-nums text-muted">
                            {point.point}.
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold leading-5 text-slate-800">{point.label}</p>
                            <p className="text-xs leading-4 text-slate-500">{point.hint}</p>
                          </div>
                        </div>
                        <div
                          role="radiogroup"
                          aria-label={`${point.point}. ${point.label}`}
                          className="flex shrink-0 items-center gap-1.5 self-start sm:self-auto"
                        >
                          {READINESS_ANSWERS.map((value) => {
                            const chosen = answer === value;
                            const tone = chosen
                              ? value === "yes"
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : value === "partly"
                                  ? "border-amber-300 bg-amber-50 text-amber-800"
                                  : "border-slate-300 bg-slate-100 text-slate-700"
                              : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700";
                            return (
                              <label
                                key={value}
                                className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary ${tone}`}
                              >
                                <input
                                  type="radio"
                                  name={`readiness-${point.key}`}
                                  value={value}
                                  checked={chosen}
                                  onChange={() => setValue(readinessAnswerKey(point.key), value)}
                                  className="sr-only"
                                />
                                {READINESS_ANSWER_LABEL[value]}
                              </label>
                            );
                          })}
                        </div>
                      </li>
                    );
                  })}
                </ol>

                {readinessScore.complete ? (
                  <div
                    className={`rounded-xl border px-3 py-3 ${
                      readinessScore.verdict === "strong"
                        ? "border-emerald-200 bg-emerald-50/70"
                        : readinessScore.verdict === "develop"
                          ? "border-amber-200 bg-amber-50/70"
                          : "border-rose-200 bg-rose-50/70"
                    }`}
                  >
                    <p
                      className={`text-xs font-bold ${
                        readinessScore.verdict === "strong"
                          ? "text-emerald-800"
                          : readinessScore.verdict === "develop"
                            ? "text-amber-900"
                            : "text-rose-800"
                      }`}
                    >
                      {readinessScore.verdict === "strong"
                        ? "Strong candidate"
                        : readinessScore.verdict === "develop"
                          ? "Promising, still thin"
                          : "Low patentability as described"}{" "}
                      <span className="font-semibold tabular-nums">
                        ({readinessScore.score}/{readinessScore.max})
                      </span>
                    </p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">
                      {readinessScore.verdict === "strong"
                        ? "This reads like something a patent agent can work with. Keep the disclosure with your records."
                        : readinessScore.verdict === "develop"
                          ? "The partial answers are what a patent agent will ask for. Fill them before you file."
                          : "Too little of the disclosure can be answered to support a filing. Consider publishing it as Open source so others can build on it."}
                    </p>
                    {readinessScore.verdict === "low" ? (
                      <button
                        type="button"
                        onClick={() => setValue("ipProtection", "OPEN_SOURCE")}
                        className="mt-2 inline-flex min-h-[32px] cursor-pointer items-center rounded-lg border border-rose-300 bg-white px-3 text-xs font-bold text-rose-700 hover:bg-rose-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                      >
                        Switch to Open source
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {readinessErr ? (
                  <p className="text-xs font-medium text-rose-600">{readinessErr}</p>
                ) : null}
              </section>
            ) : null}

            {/* Attachments, Images & Code/Document Hub — placed below the main fields for a clean top-to-bottom flow. */}
            <section aria-label="Attachments and media" className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
              <div>
                <h2 className="font-heading text-xs font-bold uppercase tracking-wide text-slate-700">
                  Attachments &amp; Media
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">Documents and images. A PDF or DOCX can fill the form.</p>
              </div>
              <AttachmentUploader
                postId={draft?.id ?? null}
                onDocumentText={handleDocumentText}
                onAttachmentsChange={handleAttachmentsChange}
                compact
                allowOnRequest={PROJECT_TYPE_IDS.has(typeId)}
              />

              {uploadedImages.length > 0 ? (
                <label className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700">
                  <span className="min-w-0 flex-1">
                    Public preview image
                    <span className="block text-[11px] font-normal text-slate-500">Shown to everyone, even behind an NDA.</span>
                  </span>
                  <select
                    value={publicPreviewId}
                    onChange={(e) => setPublicPreviewId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 sm:w-56"
                  >
                    <option value="">None</option>
                    {uploadedImages.map((img) => (
                      <option key={img.id} value={img.id}>{img.fileName}</option>
                    ))}
                  </select>
                </label>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className={`rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 transition hover:border-slate-300 hover:bg-white ${showImagesBody || !hasHub ? "sm:col-span-2" : ""} ${showImagesBody ? "bg-white" : ""}`}>
                  <button
                    type="button"
                    aria-expanded={showImagesBody}
                    onClick={() => setImagesOpen((v) => !v)}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/80">
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                          <circle cx="9" cy="9" r="2" />
                          <path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21" />
                        </svg>
                      </span>
                      <span>
                        <span className="block text-xs font-bold text-slate-800">Images (optional)</span>
                        <span className="block text-[11px] text-slate-500">Add up to 5 photos or diagrams</span>
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {uploadedImages.length > 0 ? (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                          {uploadedImages.length}
                        </span>
                      ) : null}
                      <span aria-hidden="true" className="text-xs font-bold text-slate-500">
                        {showImagesBody ? "−" : "+"}
                      </span>
                    </span>
                  </button>
                  <div className={showImagesBody ? "mt-3.5 border-t border-slate-100 pt-3.5" : "hidden"}>
                    <PostImagesUploader postId={draft?.id ?? null} />
                  </div>
                </div>

                {hasHub ? (
                  <section
                    aria-labelledby="hub-heading"
                    className={`rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 transition hover:border-slate-300 hover:bg-white ${showHubBody ? "sm:col-span-2 bg-white" : ""}`}
                  >
                    <button
                      type="button"
                      aria-expanded={showHubBody}
                      onClick={() => setHubOpen((v) => !v)}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg text-left focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 ring-1 ring-amber-200/80">
                          <Icon name="codeXml" className="h-4 w-4" />
                        </span>
                        <span>
                          <h2 id="hub-heading" className="font-heading text-xs font-bold text-slate-800">
                            Code &amp; Document Hub (optional)
                          </h2>
                          <span className="block text-[11px] text-slate-500">PDF report, GitHub, Drive or demo video</span>
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        {filledHubCount > 0 ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            {filledHubCount}
                          </span>
                        ) : null}
                        <span aria-hidden="true" className="text-xs font-bold text-slate-500">
                          {showHubBody ? "−" : "+"}
                        </span>
                      </span>
                    </button>
                    <div className={showHubBody ? "mt-3.5 grid grid-cols-1 gap-3 border-t border-slate-100 pt-3.5 sm:grid-cols-2" : "hidden"}>
                      {HUB_LINKS.map(({ key, label, placeholder }) => (
                        <div key={key} className="min-w-0">
                          <label htmlFor={`hub-${key}`} className={labelCls}>
                            {label}
                          </label>
                          <input
                            id={`hub-${key}`}
                            type="url"
                            inputMode="url"
                            value={values[key] ?? ""}
                            maxLength={500}
                            placeholder={placeholder}
                            aria-invalid={hubErrs[key] ? true : undefined}
                            aria-describedby={hubErrs[key] ? `hub-${key}-error` : undefined}
                            onChange={(e) => {
                              setValue(key, e.target.value);
                              setError(null);
                              setHubErrs((previous) => (previous[key] ? { ...previous, [key]: undefined } : previous));
                            }}
                            className={`mt-1.5 ${titleInput}`}
                          />
                          {hubErrs[key] ? (
                            <p id={`hub-${key}-error`} className="mt-1 text-xs font-medium text-rose-600">
                              {hubErrs[key]}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            </section>

            {/* Terms for an NDA-gated post ONLY (applicable research/venture posts with NDA access):
                the owner confirms ownership and consents to publishing. */}
            {selectedType && ndaGated ? (
              <section aria-labelledby="ip-consent-heading" className="space-y-3 rounded-2xl border border-amber-200/80 bg-amber-50/40 p-5 shadow-sm">
                <h2 id="ip-consent-heading" className="font-heading text-xs font-bold uppercase tracking-wide text-slate-700">
                  Terms and conditions
                </h2>
                <label htmlFor="ip-consent" className="flex cursor-pointer items-start gap-3">
                  <input
                    id="ip-consent"
                    type="checkbox"
                    checked={ipConsent}
                    onChange={(e) => {
                      setValue(IP_CONSENT_KEY, e.target.checked ? IP_CONSENT_VERSION : "");
                      setConsentErr(null);
                      setError(null);
                    }}
                    aria-invalid={consentErr ? true : undefined}
                    aria-describedby={consentErr ? "ip-consent-error ip-notice" : "ip-notice"}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-[#FF9933]"
                  />
                  <span className="text-sm leading-5 text-slate-700">
                    {IP_CONSENT_TEXT}
                    <span className="text-rose-600" aria-hidden="true"> *</span>
                  </span>
                </label>
                {consentErr ? (
                  <p id="ip-consent-error" className="text-xs font-medium text-rose-600">{consentErr}</p>
                ) : null}
                <p id="ip-notice" className="flex gap-2 rounded-xl bg-white/80 px-3 py-2 text-xs leading-5 text-slate-600 ring-1 ring-slate-200/70">
                  <Glyph d={ICON.shield} className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                  <span>{IP_INDEPENDENCE_NOTICE}</span>
                </p>
              </section>
            ) : null}
          </div>

          </div>

          {/* Step 2 footer: the check strip first, then the visible reason and
              two separate actions — Publish (aria-disabled with its reason only
              when the balance is below 1) and Save draft. Editing a published
              post drops the credit rows and Publish: one action, Save changes. */}
          {step >= 2 ? (
            <footer className="shrink-0 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
              {error ? <p role="alert" className="mb-2 text-sm font-medium text-rose-600">{error}</p> : null}
              {editingPublished || accountType !== "institution" ? null : (
                <NotifyStudentsPanel
                  value={notifyChoice}
                  disabled={publishing || saving}
                  onChange={(next) => {
                    setNotifyOn(next.enabled);
                    setNotifyTypes(next.types);
                  }}
                />
              )}
              {editingPublished ? null : (
                <>
                  <CreditCheckNote status={creditState.status} message={'message' in creditState ? creditState.message : undefined} />
                  <CreditNote outOfCredits={outOfCredits} />
                </>
              )}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p role="note" className="text-xs text-slate-500" id="publish-reason">
                  {editingPublished
                    ? "Saving sends your changes straight to the live post. No credit is spent."
                    : publishReason}
                </p>
                <div className="flex shrink-0 items-center gap-2.5 [&>*]:flex-1 [&>*]:justify-center sm:[&>*]:flex-none">
                  <button
                    type="button"
                    aria-disabled={saving || publishing}
                    onClick={submit}
                    className={
                      editingPublished
                        ? "inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF9933] via-amber-500 to-amber-600 px-6 text-sm font-bold text-white shadow-md shadow-amber-500/25 transition-all hover:brightness-105 hover:shadow-lg hover:shadow-amber-500/30 active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                        : "inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 shadow-xs transition-all hover:border-slate-400 hover:bg-slate-50 hover:text-slate-950 active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:bg-white"
                    }
                  >
                    {saving ? 'Saving…' : editingPublished ? 'Save changes' : 'Save draft'}
                  </button>
                  {editingPublished ? null : (
                    <button
                      type="button"
                      id="publish-button"
                      aria-disabled={publishBlocked || publishing || saving}
                      aria-describedby="publish-reason"
                      onClick={attemptPublish}
                      className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF9933] via-amber-500 to-amber-600 px-6 text-sm font-bold text-white shadow-md shadow-amber-500/25 transition-all hover:brightness-105 hover:shadow-lg hover:shadow-amber-500/30 active:scale-[0.99] focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/50 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-disabled:hover:brightness-100"
                    >
                      {publishing ? 'Publishing…' : 'Publish'}
                    </button>
                  )}
                </div>
              </div>
            </footer>
          ) : null}
        </section>
      </div>
    </AppShell>
  );
}

/** `useSearchParams` (for `?draft=`) needs a Suspense boundary above it to build. */
export default function CreatePostPage() {
  return (
    <Suspense fallback={<CreateRouteSkeleton />}>
      <CreatePostForm />
    </Suspense>
  );
}
