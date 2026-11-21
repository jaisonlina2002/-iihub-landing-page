import type { ResumeTemplateId } from "@/features/profile/resumePdf";

/**
 * A small page-shaped (A4) picture of each resume template, drawn with plain
 * bars where the text would be. No real words are printed here: at this size
 * they would be cut off and unreadable, and the bars show the layout clearly.
 * Used on the export card and in the template chooser.
 */
export default function ResumeTemplatePreview({ id, className = "" }: { id: ResumeTemplateId; className?: string }) {
  const bar = "h-[3px] rounded-full bg-slate-300";
  const frame = `aspect-[1/1.414] w-full overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm ${className}`;

  if (id === "classic") {
    return (
      <div aria-hidden="true" className={`${frame} flex flex-col gap-1.5 p-2.5`}>
        <div className="mx-auto h-[5px] w-2/3 rounded-full bg-slate-800" />
        <div className="mx-auto h-[3px] w-1/2 rounded-full bg-slate-400" />
        <div className="mt-1.5 h-px bg-slate-700" />
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-5/6`} />
        <div className="mt-1 h-px bg-slate-700" />
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-2/3`} />
        <div className={`${bar} w-3/4`} />
        <div className="mt-1 h-px bg-slate-700" />
        <div className={`${bar} w-1/2`} />
      </div>
    );
  }
  if (id === "modern") {
    return (
      <div aria-hidden="true" className={`${frame} flex`}>
        <div className="flex w-[34%] flex-col gap-1.5 bg-[#1E1B4B] p-2">
          <div className="h-6 w-6 rounded-sm bg-white/70" />
          <div className="mt-1 h-[3px] w-full rounded-full bg-[#FF9933]" />
          <div className="h-[3px] w-3/4 rounded-full bg-white/50" />
          <div className="h-[3px] w-2/3 rounded-full bg-white/50" />
          <div className="mt-1 h-[3px] w-full rounded-full bg-[#FF9933]" />
          <div className="h-[3px] w-1/2 rounded-full bg-white/50" />
        </div>
        <div className="flex flex-1 flex-col gap-1.5 p-2.5">
          <div className="h-[5px] w-4/5 rounded-full bg-[#1E1B4B]" />
          <div className="h-[3px] w-3/5 rounded-full bg-[#4f46e5]" />
          <div className="mt-1 h-[3px] w-6 rounded-full bg-[#FF9933]" />
          <div className={`${bar} w-full`} />
          <div className={`${bar} w-5/6`} />
          <div className={`${bar} w-full`} />
          <div className="mt-1 h-[3px] w-6 rounded-full bg-[#FF9933]" />
          <div className={`${bar} w-3/4`} />
          <div className={`${bar} w-2/3`} />
        </div>
      </div>
    );
  }
  return (
    <div aria-hidden="true" className={`${frame} flex flex-col`}>
      <div className="flex flex-col gap-1.5 bg-[#1E1B4B] px-2.5 py-3">
        <div className="h-[5px] w-3/5 rounded-full bg-white" />
        <div className="h-[3px] w-2/5 rounded-full bg-[#FF9933]" />
      </div>
      <div className="h-[2px] bg-[#FF9933]" />
      <div className="flex flex-col gap-1.5 p-2.5">
        <div className="flex items-center gap-1">
          <div className="h-2.5 w-[2px] bg-[#4f46e5]" />
          <div className="h-[3px] w-8 rounded-full bg-[#1E1B4B]" />
        </div>
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-4/5`} />
        <div className="mt-1 flex items-center gap-1">
          <div className="h-2.5 w-[2px] bg-[#4f46e5]" />
          <div className="h-[3px] w-10 rounded-full bg-[#1E1B4B]" />
        </div>
        <div className={`${bar} w-full`} />
        <div className={`${bar} w-2/3`} />
      </div>
    </div>
  );
}
