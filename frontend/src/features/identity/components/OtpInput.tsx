'use client';

import { useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { OTP_LENGTH } from '@/shared/validation/auth';

const BOXES = Array.from({ length: OTP_LENGTH }, (_, index) => index);

export interface OtpInputProps {
  /** The six digits as one string — the parent owns this state. */
  value: string;
  onChange: (value: string) => void;
  /** Marks every box invalid and wires `aria-invalid`. */
  invalid?: boolean;
  /** Id of the text describing the error, wired via `aria-describedby`. */
  describedBy?: string;
  /** Visible label above the boxes. */
  label?: string;
}

/**
 * The six one-time-code boxes, shared by the screens that collect a code.
 *
 * Lifted out of the reset screen when the code moved into the forgot-password
 * flow, so the typing behaviour lives in exactly one place:
 *
 * - typing a digit jumps to the next box,
 * - Backspace on an empty box steps back,
 * - pasting six digits fills them all and focuses the last one,
 * - anything that is not a digit is dropped, so `12 34-56` becomes `123456`
 *   before the validator ever sees it.
 *
 * The component is fully controlled: it never owns the digits, so a parent
 * can reset or prefill them without a key change.
 */
export default function OtpInput({
  value,
  onChange,
  invalid,
  describedBy,
  label = 'Verification code',
}: OtpInputProps) {
  const boxesRef = useRef<Array<HTMLInputElement | null>>([]);

  const digits = Array.from(
    { length: OTP_LENGTH },
    (_, index) => value[index] ?? ''
  );

  function setDigit(index: number, raw: string) {
    const digit = raw.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = digit;
    onChange(next.join(''));

    if (digit && index < OTP_LENGTH - 1) {
      boxesRef.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(
    index: number,
    event: KeyboardEvent<HTMLInputElement>
  ) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      boxesRef.current[index - 1]?.focus();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = event.clipboardData
      .getData('text')
      .replace(/\D/g, '')
      .slice(0, OTP_LENGTH);

    if (!pasted) return;
    event.preventDefault();

    onChange(Array.from({ length: OTP_LENGTH }, (_, index) => pasted[index] ?? '').join(''));
    boxesRef.current[Math.min(pasted.length, OTP_LENGTH - 1)]?.focus();
  }

  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>

      <div className="flex justify-center gap-2 sm:gap-3">
        {BOXES.map((index) => (
          <input
            key={index}
            ref={(node) => {
              boxesRef.current[index] = node;
            }}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={1}
            value={digits[index]}
            aria-label={`${label} digit ${index + 1}`}
            aria-invalid={invalid ? true : undefined}
            aria-describedby={invalid ? describedBy : undefined}
            onChange={(event) => setDigit(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={handlePaste}
            className="h-11 w-10 rounded-xl border border-slate-300 text-center text-lg font-semibold text-slate-900 transition-colors outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/10 sm:h-12 sm:w-12"
          />
        ))}
      </div>
    </div>
  );
}
