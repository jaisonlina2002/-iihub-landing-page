"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  /** Lets a <label htmlFor> point at the control. */
  id?: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  /** Shown when `value` matches no option (for example the empty "Select" choice). */
  placeholder?: string;
  disabled?: boolean;
  /** Names the control when there is no visible label. */
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-required"?: boolean;
  /** Red border and ring, as the text fields show on an error. */
  invalid?: boolean;
  /** Called when focus leaves the control, for "touched" validation. */
  onBlur?: () => void;
}

const PANEL_MAX_HEIGHT = 264;
const GAP = 6;

/**
 * A dropdown that replaces the browser's own <select>, so the closed control,
 * the arrow and the list of choices all match the rest of the form.
 *
 * - Down arrow turns indigo and flips when open.
 * - The list opens below, or above when there is not enough room, and is
 *   drawn in a portal so a scrolling form cannot clip it.
 * - Keyboard: Arrow keys, Home/End, Enter or Space to choose, Escape to
 *   close, and typing letters jumps to a matching choice.
 */
export default function Select({
  id,
  value,
  onChange,
  options,
  placeholder = "Select",
  disabled,
  invalid,
  onBlur,
  ...aria
}: SelectProps) {
  const autoId = useId();
  const listId = `${autoId}-list`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [place, setPlace] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
  } | null>(null);

  const selectedIndex = options.findIndex((option) => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  // The empty choice ("MMM", "Select level") reads as a placeholder, not a value.
  const hasValue = selected !== undefined && selected.value !== "";

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const openList = useCallback(() => {
    if (disabled) return;
    setActive(selectedIndex >= 0 ? selectedIndex : 0);
    setOpen(true);
  }, [disabled, selectedIndex]);

  // Place the list under (or over) the control, before it is painted.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - GAP - 8;
    const above = rect.top - GAP - 8;
    const dropUp = below < Math.min(PANEL_MAX_HEIGHT, options.length * 40 + 12) && above > below;
    setPlace(
      dropUp
        ? {
            left: rect.left,
            width: rect.width,
            bottom: window.innerHeight - rect.top + GAP,
            maxHeight: Math.min(PANEL_MAX_HEIGHT, above),
          }
        : {
            left: rect.left,
            width: rect.width,
            top: rect.bottom + GAP,
            maxHeight: Math.min(PANEL_MAX_HEIGHT, below),
          },
    );
  }, [open, options.length]);

  // Close on an outside click, on resize, and when the page scrolls under it.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    // The list is positioned from the control, so it closes when the page
    // scrolls the control away - but not for scrolling that leaves it in place.
    const startTop = triggerRef.current?.getBoundingClientRect().top ?? 0;
    const onScroll = (event: Event) => {
      if (panelRef.current?.contains(event.target as Node)) return;
      const top = triggerRef.current?.getBoundingClientRect().top ?? startTop;
      if (Math.abs(top - startTop) > 1) close(false);
    };
    const onResize = () => close(false);
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, close]);

  // Keep the highlighted choice in view.
  useEffect(() => {
    if (!open) return;
    panelRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, place]);

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    close(true);
  }

  function jumpToTyped(key: string) {
    const now = Date.now();
    typed.current.text =
      now - typed.current.at > 700 ? key.toLowerCase() : typed.current.text + key.toLowerCase();
    typed.current.at = now;
    const match = options.findIndex((option) =>
      option.label.toLowerCase().startsWith(typed.current.text),
    );
    if (match >= 0) setActive(match);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;

    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        openList();
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActive((current) => Math.min(options.length - 1, current + 1));
        break;
      case "ArrowUp":
        event.preventDefault();
        setActive((current) => Math.max(0, current - 1));
        break;
      case "Home":
        event.preventDefault();
        setActive(0);
        break;
      case "End":
        event.preventDefault();
        setActive(options.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        choose(active);
        break;
      case "Escape":
        event.preventDefault();
        close(true);
        break;
      case "Tab":
        close(false);
        break;
      default:
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
          jumpToTyped(event.key);
        }
    }
  }

  const tone = invalid
    ? "border-rose-400 focus-visible:border-rose-500 focus-visible:ring-rose-100"
    : open
      ? "border-indigo-500 ring-4 ring-indigo-100"
      : "border-slate-300 hover:border-slate-400 focus-visible:border-brand-navy focus-visible:ring-brand-navy/10";

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={aria["aria-label"]}
        aria-invalid={aria["aria-invalid"]}
        aria-describedby={aria["aria-describedby"]}
        aria-required={aria["aria-required"]}
        disabled={disabled}
        onBlur={onBlur}
        onClick={() => (open ? close(false) : openList())}
        onKeyDown={onKeyDown}
        className={`flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-xl border bg-white px-3.5 text-left text-sm shadow-sm outline-none transition focus-visible:ring-4 disabled:cursor-not-allowed disabled:opacity-60 ${tone}`}
      >
        <span className={`truncate ${hasValue ? "text-slate-900" : "text-slate-400"}`}>
          {hasValue ? selected.label : placeholder}
        </span>
        <svg
          viewBox="0 0 20 20"
          aria-hidden="true"
          className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
            open ? "rotate-180 text-indigo-600" : "text-slate-500"
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 7.5l5 5 5-5" />
        </svg>
      </button>

      {open && place
        ? createPortal(
            <ul
              ref={panelRef}
              id={listId}
              role="listbox"
              tabIndex={-1}
              style={{
                position: "fixed",
                left: place.left,
                width: place.width,
                top: place.top,
                bottom: place.bottom,
                maxHeight: place.maxHeight,
              }}
              className="z-[100] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_18px_40px_-12px_rgba(15,23,42,0.28)] ring-1 ring-slate-900/5"
            >
              {options.map((option, index) => {
                const isSelected = option.value === value;
                return (
                  <li
                    key={option.value || `empty-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    data-index={index}
                    onMouseEnter={() => setActive(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => choose(index)}
                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                      index === active ? "bg-indigo-50 text-indigo-900" : "text-slate-700"
                    } ${isSelected ? "font-semibold" : ""}`}
                  >
                    <span className="truncate">{option.label}</span>
                    {isSelected ? (
                      <svg
                        viewBox="0 0 20 20"
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-indigo-600"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M4.5 10.5l3.5 3.5 7.5-8" />
                      </svg>
                    ) : null}
                  </li>
                );
              })}
            </ul>,
            document.body,
          )
        : null}
    </>
  );
}
