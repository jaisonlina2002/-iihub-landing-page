/**
 * A composed picture of the product for the hero: a project, an opening and a
 * mentor request, drawn as the real interface would show them. Everything here
 * is illustrative and labelled that way; it carries no names, companies or
 * figures. It is described once for assistive technology and hidden inside.
 */

const SHADOW = 'shadow-[0_30px_60px_-30px_rgba(16,19,24,0.45),0_2px_6px_rgba(16,19,24,0.06)]';

function ProjectCard() {
  return (
    <div className={`rounded-2xl border border-[#101318]/10 bg-white p-6 ${SHADOW}`}>
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A6070]">
        <span>PG project</span>
        <span className="flex items-center gap-1.5 text-[#B45F06]">
          <span className="h-1.5 w-1.5 rounded-full bg-[#E07B16]" />
          Ready to patent
        </span>
      </div>
      <p className="font-display mt-4 text-[1.7rem] leading-[1.1] text-[#101318]">
        Low-cost soil sensor network for small farms
      </p>
      <p className="mt-3 text-sm leading-6 text-[#5A6070]">
        A working prototype, looking for a mentor and a pilot partner.
      </p>

      <div className="mt-5 flex items-center gap-1 rounded-lg bg-[#F5F1E8] p-1 text-xs font-semibold">
        <span className="rounded-md px-3 py-1.5 text-[#5A6070]">Open</span>
        <span className="rounded-md bg-[#101318] px-3 py-1.5 text-white">Ready to Patent</span>
        <span className="rounded-md px-3 py-1.5 text-[#5A6070]">Patented</span>
      </div>

      <div className="mt-5 flex items-center justify-between border-t border-[#101318]/10 pt-4 text-xs text-[#5A6070]">
        <span className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#101318] text-[10px] font-bold text-white">
            S
          </span>
          Student &middot; verified institution
        </span>
      </div>
    </div>
  );
}

function OpeningCard() {
  return (
    <div className={`rounded-2xl bg-[#101318] p-6 text-white ${SHADOW}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">
        Internship opening
      </p>
      <p className="font-display mt-3 text-2xl leading-tight">Embedded systems intern</p>
      <p className="mt-2 text-sm text-white/70">Remote &middot; 3 months &middot; Stipend listed</p>
      <p className="mt-5 inline-flex rounded-lg bg-[#F29A38] px-4 py-2 text-xs font-bold text-[#101318]">
        Applications open
      </p>
    </div>
  );
}

function MentorCard() {
  return (
    <div className={`rounded-2xl border border-[#101318]/10 bg-white p-5 ${SHADOW}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#5A6070]">
        Mentor request
      </p>
      <p className="mt-2 text-sm font-medium leading-6 text-[#101318]">
        A mentor would like to review your thesis.
      </p>
      <div className="mt-3 flex gap-2 text-xs font-semibold">
        <span className="rounded-md bg-[#1B6B3A] px-3 py-1.5 text-white">Accept</span>
        <span className="rounded-md border border-[#101318]/15 px-3 py-1.5 text-[#101318]">Not now</span>
      </div>
    </div>
  );
}

export default function HeroCanvas() {
  return (
    <figure className="w-full">
      <div
        role="img"
        aria-label="Example of a project, an internship opening and a mentor request as they appear on IIHub"
        className="relative flex flex-col gap-4 md:block md:h-[36rem]"
      >
        <div aria-hidden="true" className="md:absolute md:left-0 md:top-0 md:w-[88%]">
          <ProjectCard />
        </div>
        <div aria-hidden="true" className="md:absolute md:right-0 md:top-[17.5rem] md:w-[54%]">
          <OpeningCard />
        </div>
        <div aria-hidden="true" className="md:absolute md:bottom-0 md:left-0 md:w-[48%]">
          <MentorCard />
        </div>
      </div>
      <figcaption className="mt-4 text-xs text-[#5A6070]">
        Illustrative examples of what you will see on IIHub.
      </figcaption>
    </figure>
  );
}
