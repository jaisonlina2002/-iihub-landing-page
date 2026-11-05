"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import type { FeedPost } from "@/lib/api/feed";
import type { PatentStatus } from "@/lib/autofill/autofill";
import { fetchCreditState } from "@/lib/posts/credits";
import {
  ndaRecordFor,
  ndaTokensSpent,
  recordNdaSignature,
  saveRepoUrls,
  savedRepoUrls,
  type RepoUrls,
} from "@/lib/posts/nda";

/**
 * The "📁 Code & Document Hub" panel of a feed card, laid out like the
 * prototype (home.html, panel-…-assets):
 *
 *   Research document   a watermarked PDF card: "{title}.pdf" + the
 *                       "Watermarked PDF" badge and the PDF link
 *   Active repositories GitHub (githubRepoUrl) and Google Drive
 *                       (googleDriveUrl); the author also gets the
 *                       "Adjust repository anchors" editor with a
 *                       "Save Repo URLs" action
 *   Hardware demo       an embedded player for demoVideoUrl (YouTube, Vimeo,
 *                       Google Drive, or a direct .mp4/.webm), else a link
 *
 * Patent handling (patentStatus in the post's details):
 *   READY_FOR_PATENT  yellow badge  ┐ locked for everyone except the author
 *   PATENTED          red badge     ┘ until they sign the NDA (2 tokens)
 *   OPEN / NONE / missing         open
 *
 * The lock's "Sign NDA to Unlock" opens the digital signature modal: it
 * reads the live wallet balance, needs the full legal name, verifies at
 * least {@link NDA_TOKEN_COST} tokens, deducts them, records the signature
 * and switches this tab to the unlocked view. When a server endpoint is
 * wired through `onSignNda` it becomes the authority (it records and
 * spends); until then the signature and the spend are recorded in this
 * browser (lib/posts/nda.ts) exactly like the prototype's local ledger.
 *
 * IMPORTANT — the assets themselves still arrive in the post's `details`,
 * so anyone can read them in the network response. Real protection needs
 * the posts API to leave them out for viewers who have not signed.
 */

export const NDA_TOKEN_COST = 2;

const STATUS_COPY: Record<Exclude<PatentStatus, "NONE">, { label: string; badge: string }> = {
  READY_FOR_PATENT: { label: "Ready for Patent", badge: "border-amber-300 bg-amber-50 text-amber-800" },
  PATENTED: { label: "Patented", badge: "border-rose-300 bg-rose-50 text-rose-700" },
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : "");
const isHttp = (v: string) => /^https?:\/\/\S+$/i.test(v);

export function patentStatusOf(details: unknown): PatentStatus {
  const raw = str((details as Record<string, unknown> | null | undefined)?.patentStatus).toUpperCase();
  return raw === "READY_FOR_PATENT" || raw === "PATENTED" ? raw : "NONE";
}

export function PatentBadge({ status }: { status: PatentStatus }) {
  if (status === "NONE") return null;
  const copy = STATUS_COPY[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-bold ${copy.badge}`}>
      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3z" />
      </svg>
      {copy.label}
    </span>
  );
}

/** How a demo link can be played inline, or null when it can only be linked. */
export function videoEmbed(url: string): { kind: "iframe" | "video"; src: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  const id = (s: string | null | undefined) => (s && /^[\w-]{6,}$/.test(s) ? s : null);

  if (host === "youtu.be") {
    const v = id(u.pathname.slice(1));
    return v ? { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${v}` } : null;
  }
  if (host === "youtube.com") {
    const v = id(u.searchParams.get("v")) ?? id(u.pathname.match(/^\/(?:shorts|embed)\/([\w-]+)/)?.[1]);
    return v ? { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${v}` } : null;
  }
  if (host === "vimeo.com") {
    const v = u.pathname.match(/\/(\d+)/)?.[1];
    return v ? { kind: "iframe", src: `https://player.vimeo.com/video/${v}` } : null;
  }
  if (host === "drive.google.com") {
    const v = id(u.pathname.match(/\/file\/d\/([\w-]+)/)?.[1]);
    return v ? { kind: "iframe", src: `https://drive.google.com/file/d/${v}/preview` } : null;
  }
  if (/\.(mp4|webm)$/i.test(u.pathname)) return { kind: "video", src: u.toString() };
  return null;
}

function hostOf(href: string): string {
  try {
    return new URL(href).host.replace(/^www\./, "");
  } catch {
    return href;
  }
}

/** "github.com/org/repo" for display. */
function shortUrl(href: string): string {
  try {
    const u = new URL(href);
    return `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return href;
  }
}

/** The PDF's file name on the card: the post title, safely a file name. */
function pdfFileName(title: string | null | undefined): string {
  const base = (title ?? "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/, "");
  return base ? `${base}.pdf` : "research-document.pdf";
}

const sectionLabel = "block text-[9px] font-bold uppercase tracking-widest text-[#777587]";

/**
 * The digital signature modal (home.html's nda-request-modal): the patent
 * tag, the clauses, the live wallet ledger, the signature line and the
 * "Sign & Deduct" action. It verifies the balance itself; `sign` performs
 * the recording and the spending (server endpoint when one exists, the
 * local ledger otherwise) and throws the message to show on failure.
 */
function NdaSignatureModal({
  statusLabel,
  authorName,
  serverLedger,
  sign,
  onClose,
}: {
  statusLabel: string;
  authorName?: string;
  /** True when a server endpoint records and spends — then its balance is the truth. */
  serverLedger: boolean;
  sign: (signature: string) => Promise<void>;
  onClose: () => void;
}) {
  const [signature, setSignature] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);

  // The wallet is read the moment the modal opens: the server's balance,
  // minus whatever this browser has already spent on NDAs (unless the
  // server keeps that ledger itself).
  useEffect(() => {
    let alive = true;
    fetchCreditState().then((state) => {
      if (!alive) return;
      if (state.status === "ready") {
        setBalance(Math.max(0, state.summary.balance - (serverLedger ? 0 : ndaTokensSpent())));
        setBalanceError(null);
      } else {
        setBalance(null);
        setBalanceError("Your token balance could not be checked right now.");
      }
    });
    return () => {
      alive = false;
    };
  }, [serverLedger]);

  async function submit() {
    const name = signature.trim();
    if (!name) {
      setError("E-Signature verification requires your full name.");
      return;
    }
    if (balance === null) {
      setError(balanceError ?? "Your token balance could not be checked right now.");
      return;
    }
    if (balance < NDA_TOKEN_COST) {
      setError("Ledger limit warning: Recharge additional tokens to continue.");
      return;
    }
    setSigning(true);
    setError(null);
    try {
      await sign(name);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error && cause.message ? cause.message : "Could not sign the NDA. Try again.");
    } finally {
      setSigning(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nda-modal-title"
        className="max-h-[90dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-rose-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <h3 id="nda-modal-title" className="text-sm font-extrabold text-[#0b1c30]">
              Protected Intellectual Property
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-lg leading-none text-slate-400 hover:bg-slate-100 hover:text-slate-600 focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-400"
          >
            ×
          </button>
        </div>

        <p className="text-xs leading-relaxed text-[#565e74]">
          The author has flagged this project as <strong className="text-[#0b1c30]">{statusLabel}</strong>
          {authorName ? ` (authored by ${authorName})` : ""}. System rules require you to sign a secure digital NDA
          (Non-Disclosure Agreement) and exchange <strong className="text-[#0b1c30]">{NDA_TOKEN_COST} tokens</strong> to
          gain developer folder access.
        </p>

        <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] text-[#565e74]">
          <span className="block text-[9px] font-bold uppercase text-rose-600">NDA clauses summary</span>
          <p>1. You promise not to reproduce or copy the protected files.</p>
          <p>2. The IP stays under the author&apos;s ownership.</p>
          <p>3. This signature is recorded against the post as an audit entry.</p>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-bold text-[#92400E]">
          <span className="tabular-nums">
            Wallet Token Ledger: <span aria-hidden="true">🪙</span>{" "}
            {balance !== null ? balance : balanceError ? "—" : "…"}
          </span>
          <span className="text-[10px] font-semibold">costs {NDA_TOKEN_COST} tokens</span>
        </div>

        <div className="space-y-1">
          <label htmlFor="nda-signature" className="block text-[10px] font-bold uppercase text-slate-500">
            Input Electronic Signature to Unlock
          </label>
          <input
            id="nda-signature"
            type="text"
            value={signature}
            onChange={(event) => setSignature(event.target.value)}
            placeholder="Type your full legal name..."
            autoFocus
            className="w-full rounded-lg border border-slate-300 p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        {error ? (
          <p role="alert" className="text-[11px] font-medium text-rose-600">
            {error}
          </p>
        ) : null}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="w-1/2 cursor-pointer rounded-xl bg-slate-100 py-2.5 text-xs font-bold text-slate-700 transition-all hover:bg-slate-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={signing}
            className="w-1/2 cursor-pointer rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white shadow transition-all hover:bg-rose-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-300 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {signing ? "Signing…" : `Sign & Deduct ${NDA_TOKEN_COST} Tokens`}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function CodeDocumentHub({
  post,
  ndaSigned = false,
  onSignNda,
}: {
  post: Pick<FeedPost, "id" | "title" | "mine" | "details"> & {
    attachmentCount?: number;
    /** The embedded author block, when the feed carried one (for the modal's byline). */
    author?: { displayName: string };
  };
  /** True once the server says this viewer has signed the NDA for this post. */
  ndaSigned?: boolean;
  /**
   * Signs the NDA on the server (recording the signature and spending the
   * tokens); the signature the viewer typed is handed over. Not given until
   * that endpoint exists — then this browser's ledger does it instead.
   */
  onSignNda?: (signature: string) => Promise<void>;
}) {
  const details = (post.details ?? {}) as Record<string, unknown>;
  const status = patentStatusOf(details);
  const [signed, setSigned] = useState(false);
  const [deducted, setDeducted] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  // The author's saved repository anchors (loaded after mount, so the
  // server render and the first client render agree).
  const [savedRepos, setSavedRepos] = useState<RepoUrls | null>(null);
  const [repoDraft, setRepoDraft] = useState<RepoUrls>({ github: "", drive: "" });
  const [repoSaved, setRepoSaved] = useState(false);
  const [repoError, setRepoError] = useState<string | null>(null);

  // A signing made earlier (in this browser) unlocks straight away and
  // shows what it spent.
  useEffect(() => {
    const record = ndaRecordFor(post.id);
    setSigned(record !== null);
    setDeducted(record?.tokensSpent ?? 0);
    const saved = savedRepoUrls(post.id);
    setSavedRepos(saved);
    setRepoDraft(
      saved ?? { github: str((post.details ?? {}).githubRepoUrl), drive: str((post.details ?? {}).googleDriveUrl) },
    );
    // post.details is re-read only when the post changes; re-running on its
    // identity would reset the author's half-typed edit on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  const gated = status !== "NONE";
  const unlocked = !gated || post.mine === true || ndaSigned || signed;

  const pdf = str(details.documentPdfUrl);
  const github = savedRepos ? savedRepos.github : str(details.githubRepoUrl);
  const drive = savedRepos ? savedRepos.drive : str(details.googleDriveUrl);
  const demo = str(details.demoVideoUrl);
  const links = {
    pdf: isHttp(pdf) ? pdf : "",
    github: isHttp(github) ? github : "",
    drive: isHttp(drive) ? drive : "",
    demo: isHttp(demo) ? demo : "",
  };
  const embed = links.demo ? videoEmbed(links.demo) : null;
  const files = post.attachmentCount ?? 0;
  const nothing = !links.pdf && !links.github && !links.drive && !links.demo && files === 0;

  /** The signing itself: the server's endpoint when there is one, else this browser's ledger. */
  async function signWith(signature: string) {
    if (onSignNda) {
      await onSignNda(signature);
      recordNdaSignature(post.id, signature, 0); // the server spent the tokens
      setSigned(true);
      return;
    }
    recordNdaSignature(post.id, signature, NDA_TOKEN_COST);
    setSigned(true);
    setDeducted(NDA_TOKEN_COST);
  }

  function saveRepos() {
    const githubUrl = repoDraft.github.trim();
    const driveUrl = repoDraft.drive.trim();
    const invalid = [githubUrl, driveUrl].some((value) => value !== "" && !isHttp(value));
    if (invalid) {
      setRepoError("Links must start with https://.");
      setRepoSaved(false);
      return;
    }
    saveRepoUrls(post.id, { github: githubUrl, drive: driveUrl });
    setSavedRepos({ github: githubUrl, drive: driveUrl });
    setRepoError(null);
    setRepoSaved(true);
  }

  if (!unlocked) {
    const copy = STATUS_COPY[status as Exclude<PatentStatus, "NONE">];
    return (
      <div className="space-y-2">
        <PatentBadge status={status} />
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-[#c3ceec] bg-white p-5 text-center">
          <svg viewBox="0 0 24 24" className="h-6 w-6 text-rose-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          <p className="text-xs font-extrabold text-[#0b1c30]">Code &amp; Document Hub is Protected</p>
          <p className="max-w-xs text-[10px] leading-relaxed text-[#565e74]">
            This project is tagged <strong className="text-[#0b1c30]">{copy.label}</strong>. Sign a digital NDA (costs{" "}
            {NDA_TOKEN_COST} tokens) to reveal the GitHub link, Google Drive link, research PDFs, and hardware demo video.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-[10px] font-bold text-white shadow transition-colors hover:bg-rose-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
          >
            Sign NDA to Unlock
          </button>
        </div>
        {modalOpen ? (
          <NdaSignatureModal
            statusLabel={copy.label}
            authorName={post.author?.displayName}
            serverLedger={onSignNda !== undefined}
            sign={signWith}
            onClose={() => setModalOpen(false)}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {gated ? (
        <div className="flex flex-wrap items-center gap-2">
          <PatentBadge status={status} />
          <span className="text-[10px] text-[#565e74]">
            {post.mine === true ? "Visible to you as the author." : "Unlocked with your NDA."}
          </span>
          {deducted > 0 ? (
            <span className="text-[10px] font-semibold text-[#565e74]">
              {deducted} tokens deducted from your wallet ledger.
            </span>
          ) : null}
        </div>
      ) : null}

      {nothing ? (
        <p className="rounded-lg border border-dashed border-[#c3ceec] bg-white px-3 py-2.5 text-[11px] text-[#565e74]">
          No research document, repositories or demo video are linked to this post yet.
        </p>
      ) : null}

      {links.pdf || files > 0 ? (
        <div className="space-y-1.5">
          <span className={sectionLabel}>Research documents</span>
          {links.pdf ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-2.5">
              <span className="flex min-w-0 items-center gap-2">
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-[9px] font-bold text-rose-600">
                  PDF
                </span>
                <span className="min-w-0">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="block truncate text-xs font-bold text-[#0b1c30]">{pdfFileName(post.title)}</span>
                    <span className="shrink-0 rounded-full bg-[#0F172A] px-2 py-0.5 text-[9px] font-bold text-white">
                      Watermarked PDF
                    </span>
                  </span>
                  <span className="block truncate font-mono text-[9px] text-[#777587]">{hostOf(links.pdf)}</span>
                </span>
              </span>
              <a
                href={links.pdf}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 rounded-lg bg-[#0F172A] px-3 py-1.5 text-[10px] font-bold text-white shadow hover:bg-[#1E293B]"
              >
                Open PDF<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </div>
          ) : null}
          {files > 0 ? (
            <Link href={`/post/${post.id}`} className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-white p-2.5 hover:border-[#c3c0ff]">
              <span className="text-xs font-bold text-[#0b1c30]">
                {files} {files === 1 ? "file" : "files"} attached
              </span>
              <span className="text-[10px] font-semibold text-[#3525cd]">Open post to download</span>
            </Link>
          ) : null}
        </div>
      ) : null}

      {links.github || links.drive || post.mine === true ? (
        <div className="space-y-1.5">
          <span className={sectionLabel}>Active repositories</span>
          <div className="flex flex-col gap-2">
            {links.github ? (
              <a
                href={links.github}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg bg-[#0F172A] px-3 py-2 text-left text-[11px] font-bold text-white shadow hover:bg-[#1E293B]"
              >
                <span className="shrink-0">GitHub Repo</span>
                <span className="truncate font-mono text-[9px] text-slate-300">{shortUrl(links.github)}</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
            {links.drive ? (
              <a
                href={links.drive}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg bg-[#24a0ed] px-3 py-2 text-left text-[11px] font-bold text-white shadow hover:brightness-95"
              >
                <span className="shrink-0">Google Drive</span>
                <span className="truncate font-mono text-[9px] text-blue-100">{hostOf(links.drive)}</span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
          </div>

          {/* The author's live repository anchors (prototype's author view). */}
          {post.mine === true ? (
            <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-2.5">
              <span className="block text-[9px] font-bold uppercase text-indigo-700">
                Adjust repository anchors (author view)
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label htmlFor="repo-github" className="space-y-1 text-[10px] font-semibold text-[#777587]">
                  GitHub Link
                  <input
                    id="repo-github"
                    type="url"
                    value={repoDraft.github}
                    onChange={(event) => {
                      setRepoDraft((draft) => ({ ...draft, github: event.target.value }));
                      setRepoSaved(false);
                    }}
                    placeholder="https://github.com/org/repo"
                    className="w-full rounded-lg border border-slate-300 bg-white p-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
                <label htmlFor="repo-drive" className="space-y-1 text-[10px] font-semibold text-[#777587]">
                  Google Drive Link
                  <input
                    id="repo-drive"
                    type="url"
                    value={repoDraft.drive}
                    onChange={(event) => {
                      setRepoDraft((draft) => ({ ...draft, drive: event.target.value }));
                      setRepoSaved(false);
                    }}
                    placeholder="https://drive.google.com/drive/folders/…"
                    className="w-full rounded-lg border border-slate-300 bg-white p-1.5 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </label>
              </div>
              {repoError ? (
                <p role="alert" className="text-[10px] font-medium text-rose-600">
                  {repoError}
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={saveRepos}
                  className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-[10px] font-extrabold text-white shadow hover:bg-indigo-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300"
                >
                  Save Repo URLs
                </button>
                {repoSaved ? (
                  <span role="status" className="text-[10px] font-semibold text-emerald-700">
                    Repo URLs saved.
                  </span>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {links.demo ? (
        <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-white p-3">
          <span className={sectionLabel}>Hardware demo / live simulation</span>
          {embed?.kind === "iframe" ? (
            <div className="relative aspect-video overflow-hidden rounded-lg bg-[#0F172A]">
              <iframe
                src={embed.src}
                title={`Demo video for ${post.title ?? "this post"}`}
                loading="lazy"
                allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
                className="absolute inset-0 h-full w-full border-0"
              />
            </div>
          ) : embed?.kind === "video" ? (
            <video src={embed.src} controls preload="metadata" className="aspect-video w-full rounded-lg bg-[#0F172A]" />
          ) : null}
          <a href={links.demo} target="_blank" rel="noopener noreferrer" className="inline-block text-[10px] font-semibold text-[#3525cd] hover:underline">
            {embed ? "Open the video" : `Watch the demo on ${hostOf(links.demo)}`}
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      ) : null}
    </div>
  );
}
