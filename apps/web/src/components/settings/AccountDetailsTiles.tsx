"use client";

import { BadgeCheck, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";

import ContactDialog from "@/components/account/ContactDialog";
import { announceAccountUpdated } from "@/components/app/profileEvents";
import { AccountError, setDateOfBirth, updateName, type AccountDetails, type ContactChannel } from "@/lib/api/account";

import { rowButton } from "./SettingsCard";

/**
 * The account details as one list, one detail per row: full name, email,
 * mobile number and the account type. No boxes - the rows are separated by
 * hairline dividers. Each row keeps its labelled action (Edit, Verify,
 * Change, Add) and the email and mobile rows say whether they are verified.
 */

export const ACCOUNT_TYPES: Record<string, string> = {
  individual: "Individual",
  organization: "Organisation",
  institution: "Institute",
};

function Row({ label, badge, children, actions }: { label: string; badge?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-slate-200/80 py-3.5 last:border-b-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#565e74]">{label}</p>
          {badge}
        </div>
        <div className="mt-1 break-words text-[16px] font-semibold leading-snug text-[#0b1c30]">{children}</div>
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

const Verified = () => (
  <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f7ea] px-2.5 py-0.5 text-[11px] font-bold text-[#128807]">
    <BadgeCheck className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" /> Verified
  </span>
);
const NotVerified = () => (
  <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4e0] px-2.5 py-0.5 text-[11px] font-bold text-[#a85d00]">
    <TriangleAlert className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" /> Not verified
  </span>
);

const small = `${rowButton} !min-h-[34px] !px-3 !text-[13px]`;
const field =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100";

// One shape for the Save-name button; the busy state is handled by `disabled`.
const editingRowButton =
  "min-h-[34px] cursor-pointer rounded-lg bg-[#3525cd] px-4 text-[13px] font-bold text-white hover:bg-[#2b1ea8] disabled:cursor-wait disabled:opacity-60";

/**
 * The Full name row's inline edit: swaps the row's value for two fields with
 * Save / Cancel. The API takes first / last name separately, so the saved
 * name splits on the first space.
 */
function NameRow({ fullName }: { fullName: string }) {
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function start() {
    const [head = "", ...rest] = fullName.trim().split(/\s+/);
    setFirst(head);
    setLast(rest.join(" "));
    setError(null);
    setEditing(true);
  }

  async function save() {
    if (!first.trim()) return setError("Enter your first name.");
    setSaving(true);
    setError(null);
    try {
      await updateName(first.trim(), last.trim());
      announceAccountUpdated();
      setEditing(false);
    } catch (e) {
      setError(e instanceof AccountError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <Row label="Full name" actions={<button type="button" onClick={start} className={small}>Edit name</button>}>
        {fullName || <span className="text-[#777587]">Not set</span>}
      </Row>
    );
  }
  return (
    <div className="border-b border-slate-200/80 py-3.5">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#565e74]">Full name</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="mt-2 space-y-2"
      >
        <div className="grid grid-cols-2 gap-2">
          <input aria-label="First name" value={first} onChange={(e) => setFirst(e.target.value)} maxLength={75} placeholder="First name" className={field} />
          <input aria-label="Last name" value={last} onChange={(e) => setLast(e.target.value)} maxLength={75} placeholder="Last name" className={field} />
        </div>
        {error ? <p role="alert" className="text-xs font-medium text-rose-600">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={saving} className={editingRowButton}>
            {saving ? "Saving…" : "Save name"}
          </button>
          <button type="button" disabled={saving} onClick={() => setEditing(false)} className="min-h-[34px] cursor-pointer rounded-lg px-3 text-[13px] font-bold text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

/** "2008-04-23" as "23 April 2008". */
function longDate(value: string) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

/**
 * The date of birth row. Private: it is never shown to anyone else, and it is
 * used only to know whether the person is under 18. It can be set once and
 * corrected in the first week; the server explains when it is locked.
 */
function DateOfBirthRow({ value }: { value: string }) {
  const [saved, setSaved] = useState(value);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  async function save() {
    if (!draft) return setError("Enter your date of birth.");
    if (draft > today) return setError("Your date of birth cannot be in the future.");
    setSaving(true);
    setError(null);
    try {
      const result = await setDateOfBirth(draft);
      setSaved(result.dateOfBirth);
      setEditing(false);
    } catch (e) {
      setError(e instanceof AccountError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <Row
        label="Date of birth"
        badge={<span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">Private</span>}
        actions={
          <button
            type="button"
            onClick={() => {
              setDraft(saved);
              setError(null);
              setEditing(true);
            }}
            className={small}
          >
            {saved ? "Edit" : "Add date of birth"}
          </button>
        }
      >
        {saved ? longDate(saved) : <span className="text-[#777587]">Not added</span>}
        <span className="mt-1 block text-[13px] font-normal text-[#565e74]">
          Only you can see it. We use it to know whether you are under 18.
        </span>
      </Row>
    );
  }
  return (
    <div className="border-b border-slate-200/80 py-3.5">
      <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#565e74]">Date of birth</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="mt-2 space-y-2"
      >
        <input aria-label="Date of birth" type="date" value={draft} min="1900-01-01" max={today} onChange={(e) => setDraft(e.target.value)} className={field} />
        {error ? <p role="alert" className="text-xs font-medium text-rose-600">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={saving} className={editingRowButton}>
            {saving ? "Saving…" : "Save date of birth"}
          </button>
          <button type="button" disabled={saving} onClick={() => setEditing(false)} className="min-h-[34px] cursor-pointer rounded-lg px-3 text-[13px] font-bold text-slate-600 hover:bg-slate-100">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

export default function AccountDetailsTiles({
  details,
  emailLockedReason,
}: {
  details: AccountDetails | null;
  /**
   * When set, the email cannot be changed here and this text says why. The
   * organisation workspace sets it: an organisation admin's email is the proof
   * of the organisation's work domain. Individuals leave it out (no change).
   */
  emailLockedReason?: string;
}) {
  const [dialog, setDialog] = useState<{ channel: ContactChannel; mode: "verify" | "change" } | null>(null);
  if (!details) {
    return <p className="rounded-2xl bg-[#eff4ff] px-4 py-3 text-sm text-[#565e74]">Your account details could not be loaded.</p>;
  }
  const since = details.createdAt ? new Date(details.createdAt) : null;
  const open = (channel: ContactChannel, mode: "verify" | "change") => setDialog({ channel, mode });

  return (
    <>
      <div>
        <NameRow fullName={details.fullName} />

        <Row
          label="Email address"
          badge={details.emailVerified ? <Verified /> : <NotVerified />}
          actions={
            <>
              {details.emailVerified ? null : <button type="button" onClick={() => open("email", "verify")} className={small}>Verify email</button>}
              {emailLockedReason ? null : (
                <button type="button" onClick={() => open("email", "change")} className={small}>Change email</button>
              )}
            </>
          }
        >
          {details.email}
          {emailLockedReason ? <span className="mt-1 block text-xs font-normal text-[#565e74]">{emailLockedReason}</span> : null}
        </Row>

        <Row
          label="Mobile number"
          badge={details.phone ? details.phoneVerified ? <Verified /> : <NotVerified /> : null}
          actions={
            <>
              {details.phone && !details.phoneVerified ? <button type="button" onClick={() => open("phone", "verify")} className={small}>Verify mobile</button> : null}
              <button type="button" onClick={() => open("phone", "change")} className={small}>{details.phone ? "Change mobile" : "Add mobile"}</button>
            </>
          }
        >
          {details.phone || <span className="text-[#777587]">Not added</span>}
        </Row>

        {details.accountType === "individual" ? <DateOfBirthRow value={details.dateOfBirth} /> : null}

        <Row label="Account">
          {ACCOUNT_TYPES[details.accountType] ?? details.accountType}
          {since && !Number.isNaN(since.getTime()) ? (
            <span className="mt-1 block text-[13px] font-normal text-[#565e74]">
              Member since {since.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
            </span>
          ) : null}
        </Row>
      </div>

      {dialog ? (
        <ContactDialog
          channel={dialog.channel}
          mode={dialog.mode}
          current={dialog.channel === "email" ? details.email : details.phone}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </>
  );
}
