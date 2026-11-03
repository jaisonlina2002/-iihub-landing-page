"use client";

import { useState } from "react";

import type { ProfileSetupData } from "@/lib/api/profileSetup";
import { RESUME_TEMPLATES } from "@/lib/profile/resumePdf";

import ExportResumeDialog from "./ExportResumeDialog";
import Glyph from "./Glyph";
import { ICON } from "./icons";
import ResumeTemplatePreview from "./ResumeTemplatePreview";

/**
 * "Export as PDF" on My Profile: three page-shaped previews of your own resume
 * and one button. The previews are a taste of the choice; the choosing happens
 * in the dialog.
 */
export default function ExportResumeCard({ me, fullName }: { me: ProfileSetupData | null; fullName: string }) {
  const [open, setOpen] = useState(false);

  return (
    <section aria-labelledby="export-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 id="export-heading" className="text-sm font-extrabold text-[#0F172A]">Export as PDF</h3>
        <span className="text-[11px] text-slate-500">3 templates</span>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {RESUME_TEMPLATES.map((t) => (
          <ResumeTemplatePreview key={t.id} id={t.id} />
        ))}
      </div>

      <button
        type="button"
        disabled={!me}
        onClick={() => setOpen(true)}
        className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F172A] text-xs font-bold text-white transition-colors hover:bg-[#1E1B4B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Glyph d={ICON.download} className="h-4 w-4" />
        Export as PDF
      </button>

      {open && me ? <ExportResumeDialog me={me} fullName={fullName} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}
