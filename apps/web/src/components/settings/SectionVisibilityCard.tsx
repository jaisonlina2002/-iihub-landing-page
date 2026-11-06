"use client";

import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";

import {
  DEFAULT_SECTION_VISIBILITY,
  readSectionVisibility,
  setSectionPublic,
  SECTION_VISIBILITY_EVENT,
  VISIBILITY_SECTIONS,
  type SectionVisibility,
} from "@/lib/profile/sectionVisibility";

/**
 * "Profile section visibility" in Settings: a "Show to other users: ON/OFF"
 * switch per profile section. The author's own panel always shows everything
 * (with a Public/Hidden pill per card); anyone else's view drops the OFF
 * sections. The preference lives in this browser until the profile API can
 * carry it (lib/profile/sectionVisibility.ts).
 */
export default function SectionVisibilityCard() {
  const [state, setState] = useState<SectionVisibility>(DEFAULT_SECTION_VISIBILITY);

  useEffect(() => {
    const sync = () => setState(readSectionVisibility());
    sync();
    window.addEventListener(SECTION_VISIBILITY_EVENT, sync);
    // Another tab flipping the same switches.
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SECTION_VISIBILITY_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return (
    <div className="space-y-2">
      <p className="text-[14px] text-[#565e74]">
        Choose what other people see when they open your profile. You always see every section yourself — each card in
        My profile marks whether it is public or hidden.
      </p>
      <ul className="space-y-2">
        {VISIBILITY_SECTIONS.map(({ key, label, hint }) => {
          const isPublic = state[key];
          return (
            <li
              key={key}
              className="flex items-center justify-between gap-3 rounded-xl border border-[#e8edfb] bg-white px-3.5 py-3"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[15px] font-semibold text-[#0b1c30]">
                  {isPublic ? (
                    <Eye className="h-4 w-4 shrink-0 text-[#128807]" strokeWidth={1.9} aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-4 w-4 shrink-0 text-[#93000a]" strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {label}
                </p>
                <p className="mt-0.5 truncate text-[13px] text-[#565e74]">{hint}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={`text-[11px] font-bold uppercase tracking-wide ${isPublic ? "text-[#128807]" : "text-[#93000a]"}`}
                >
                  Show to other users: {isPublic ? "ON" : "OFF"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPublic}
                  aria-label={`Show ${label} to other users`}
                  onClick={() => setState(setSectionPublic(key, !isPublic))}
                  className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] ${
                    isPublic ? "bg-[#128807]" : "bg-slate-300"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${isPublic ? "left-[22px]" : "left-0.5"}`}
                  />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
