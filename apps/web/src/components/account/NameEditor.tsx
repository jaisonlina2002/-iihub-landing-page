"use client";

import { useState, type ReactNode } from "react";

import Glyph from "@/components/app/Glyph";
import { ICON } from "@/components/app/icons";
import { announceAccountUpdated } from "@/components/app/profileEvents";
import { AccountError, updateName } from "@/lib/api/account";

/** The name heading with a pencil; clicking it swaps the name for two fields. */
export default function NameEditor({
  fullName,
  fallback,
  badge,
}: {
  fullName: string;
  /** Shown when the account has no name yet. */
  fallback: string;
  /** Optional tick or badge shown after the name. */
  badge?: ReactNode;
}) {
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
      <div className="mt-3 flex items-center gap-1.5">
        <p className="flex min-w-0 items-center gap-1.5 text-base font-extrabold text-[#0F172A]">
          <span className="truncate">{fullName || fallback}</span>
          {badge}
        </p>
        <button type="button" onClick={start} aria-label="Edit name" className="shrink-0 cursor-pointer rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600">
          <Glyph d={ICON.edit} className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="mt-3 space-y-2"
    >
      <div className="grid grid-cols-2 gap-2">
        <input aria-label="First name" value={first} onChange={(e) => setFirst(e.target.value)} maxLength={75} placeholder="First name" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" />
        <input aria-label="Last name" value={last} onChange={(e) => setLast(e.target.value)} maxLength={75} placeholder="Last name" className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" />
      </div>
      {error ? <p role="alert" className="text-xs font-medium text-rose-600">{error}</p> : null}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="min-h-[34px] cursor-pointer rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
          {saving ? "Saving…" : "Save name"}
        </button>
        <button type="button" onClick={() => setEditing(false)} disabled={saving} className="min-h-[34px] cursor-pointer rounded-lg border border-slate-300 px-3 text-xs font-bold text-slate-700 hover:bg-slate-50">
          Cancel
        </button>
      </div>
    </form>
  );
}
