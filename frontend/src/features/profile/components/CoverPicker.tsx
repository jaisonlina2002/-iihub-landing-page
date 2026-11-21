"use client";

import { useEffect, useId, useRef, useState } from "react";

import { saveCover } from "@/features/profile/api/profileSetup";
import { COVER_PRESETS, COVER_RECOMMENDED, fitCover, presetIdOf } from "@/features/profile/cover";

import Glyph from "../../../shared/ui/Glyph";
import { announceProfileUpdated } from "./profileEvents";
import { displayMessage } from "@/shared/api-client/user-message";

/**
 * "Change cover" for the profile card: a small button on the cover that opens
 * a panel with the built-in covers, an upload of your own picture, and a way
 * back to the default. Each choice is saved at once.
 */
export default function CoverPicker({ current }: { current: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const selected = presetIdOf(current);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function save(value: string) {
    setBusy(true);
    setError("");
    try {
      await saveCover(value);
      announceProfileUpdated();
      setOpen(false);
    } catch {
      setError("The cover could not be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    event.target.value = "";
    if (!picked) return;
    setError("");
    try {
      await save(await fitCover(picked));
    } catch (problem) {
      setError(displayMessage(problem, "That image could not be used."));
    }
  }

  return (
    <div ref={root} className="absolute right-2.5 top-2.5 z-20">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Change cover"
        aria-expanded={open}
        aria-controls={panelId}
        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-sm transition-colors hover:bg-black/55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <Glyph d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z" className="h-4 w-4" />
      </button>

      {open ? (
        <div id={panelId} role="dialog" aria-label="Change cover" className="absolute right-0 top-10 w-64 rounded-xl border border-[#E2E8F0] bg-white p-3 text-ink shadow-xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">Cover</p>
          <div className="mt-2 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Built-in covers">
            {COVER_PRESETS.map((preset) => {
              const on = selected === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={preset.label}
                  title={preset.label}
                  disabled={busy}
                  onClick={() => void save(preset.id === "indigo" ? "" : `preset:${preset.id}`)}
                  style={{ background: preset.css }}
                  className={`h-9 cursor-pointer rounded-lg ring-offset-2 transition disabled:cursor-wait ${on ? "ring-2 ring-primary" : "ring-1 ring-black/10 hover:ring-[#c3c0ff]"}`}
                />
              );
            })}
          </div>

          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="Upload a cover picture" onChange={(e) => void onFile(e)} />
          <button
            type="button"
            disabled={busy}
            onClick={() => file.current?.click()}
            className="mt-3 flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary-soft text-sm font-semibold text-primary transition-colors hover:bg-[#e5eeff] disabled:cursor-wait disabled:opacity-60"
          >
            <Glyph d="M12 16V4M7 9l5-5 5 5M4 20h16" className="h-4 w-4" />
            {busy ? "Saving…" : "Upload your own"}
          </button>
          <p className="mt-2 text-xs leading-snug text-muted">
            Recommended size: <span className="font-semibold text-ink">{COVER_RECOMMENDED}</span>. Your whole picture is kept, never cropped. Other shapes get a soft blurred background.
          </p>
          {selected === null ? (
            <button type="button" disabled={busy} onClick={() => void save("")} className="mt-2 w-full cursor-pointer text-center text-xs font-semibold text-muted hover:underline">
              Use the default cover
            </button>
          ) : null}
          {error ? (
            <p role="alert" className="mt-2 text-xs font-medium text-rose-700">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
