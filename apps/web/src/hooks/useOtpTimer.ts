/**
 * OTP screen controller: countdown timer, digit-box traversal, and mapping
 * of verify/resend failures onto the UI error flags (AC-01.2).
 *
 * The hook bundles the three concerns the task asks for on one screen:
 *
 *  1. Countdown - opens at 00:59 and ticks down to 00:00. `isResendEnabled`
 *     flips to `true` the moment the counter reaches 0, so the resend
 *     button can bind `disabled={!isResendEnabled}` directly.
 *  2. Traversal - a typed digit moves focus to the next box, Backspace
 *     clears the current box and moves focus back, and pasting a code
 *     fills every box in one go.
 *  3. Failure mapping - `mapOtpFailure()` turns whatever `verifyOtp()`
 *     threw into `{ flag, message, retryAfterSeconds }`, where `flag` is
 *     'wrong-otp', 'expired-otp' or 'account-locked'.
 *
 * This hook never touches the network: the screen calls `verifyOtp()` from
 * `@/lib/api/auth` and hands the rejection to `handleVerifyError()`.
 *
 * @example
 * const otp = useOtpTimer({ onComplete: submitCode });
 * // <input ref={otp.setInputRef(i)}
 * //        value={otp.digits[i]}
 * //        onChange={(e) => otp.handleChange(i, e.target.value)}
 * //        onKeyDown={(e) => otp.handleKeyDown(i, e)}
 * //        onPaste={(e) => otp.handlePaste(i, e)} />
 * // <button disabled={!otp.isResendEnabled}>Resend</button>
 * // catch (error) { otp.handleVerifyError(error); }
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';

import { GENERIC_ERROR_MESSAGE, OTP_LENGTH } from '@/lib/validation/auth';

/** Seconds the resend button stays locked after a code is sent. */
export const OTP_RESEND_SECONDS = 60;

/**
 * First value of the countdown. The spec shows a 60-second window as
 * "00:59 down to 00:00", so we open on 59 rather than 60 (which would
 * render as 01:00).
 */
const DEFAULT_START_SECONDS = OTP_RESEND_SECONDS - 1;

/** Safe, user-facing wording for each flag. Never sourced from the server. */
const FAILURE_MESSAGES: Record<OtpFailureFlag, string> = {
  'wrong-otp': 'That code is not correct. Please check it and try again.',
  'expired-otp': 'This code has expired. Please request a new one.',
  'account-locked':
    'Too many failed attempts. Please wait and try again later.',
  'network-error':
    'We could not reach the server. Check your connection and try again.',
  unknown: GENERIC_ERROR_MESSAGE,
};

/**
 * Server error codes the backend may send, mapped to a flag. Read first,
 * before the HTTP status, so an explicit code always wins.
 */
const CODE_FLAGS: Record<string, OtpFailureFlag> = {
  OTP_INVALID: 'wrong-otp',
  INVALID_OTP: 'wrong-otp',
  WRONG_OTP: 'wrong-otp',
  OTP_INCORRECT: 'wrong-otp',
  OTP_EXPIRED: 'expired-otp',
  EXPIRED_OTP: 'expired-otp',
  ACCOUNT_LOCKED: 'account-locked',
  LOGIN_LOCKED: 'account-locked',
  TOO_MANY_ATTEMPTS: 'account-locked',
  MAX_ATTEMPTS_EXCEEDED: 'account-locked',
};

/**
 * The three UI failure flags the OTP screen must be able to show, plus
 * two fallbacks so an unmapped failure still lands somewhere sensible.
 */
export type OtpFailureFlag =
  | 'wrong-otp'
  | 'expired-otp'
  | 'account-locked'
  | 'network-error'
  | 'unknown';

/** Result of mapping an API failure onto something the screen can render. */
export interface OtpFailureState {
  /** Which flag the screen should render. */
  flag: OtpFailureFlag;
  /** User-facing text; contains no server, stack or framework detail. */
  message: string;
  /** Seconds left on an account lock, when the backend supplied one. */
  retryAfterSeconds?: number;
}

/** Options accepted by {@link useOtpTimer}. */
export interface UseOtpTimerOptions {
  /** Number of digit boxes. Fixed when the hook mounts. Default 6. */
  length?: number;
  /** First value shown by the countdown. Default 59 ("00:59"). */
  startSeconds?: number;
  /** Start counting down as soon as the screen mounts. Default true. */
  autoStart?: boolean;
  /** Called once each time the code becomes complete. */
  onComplete?: (code: string) => void;
  /** Called once when the countdown reaches 00:00. */
  onExpire?: () => void;
}

/** Pads any countdown value to `mm:ss`, clamped at zero. */
export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(
    2,
    '0'
  )}`;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : undefined;
}

/**
 * Pulls `status`, `code` and `retryAfterSeconds` out of whatever was
 * thrown. Reads the plain shape used by `AuthApiError` (top-level fields)
 * as well as the axios shape (`response.status`, `response.data.code`),
 * so the mapper works with either client without importing either.
 */
function readFailureSource(error: unknown): {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
} {
  if (typeof error !== 'object' || error === null) return {};

  const source = error as Record<string, unknown>;
  const response =
    typeof source.response === 'object' && source.response !== null
      ? (source.response as Record<string, unknown>)
      : undefined;
  const data =
    response && typeof response.data === 'object' && response.data !== null
      ? (response.data as Record<string, unknown>)
      : undefined;

  return {
    status: asNumber(source.status) ?? asNumber(response?.status),
    code:
      asString(source.code) ??
      asString(source.errorCode) ??
      asString(data?.code) ??
      asString(data?.errorCode),
    retryAfterSeconds:
      asNumber(source.retryAfterSeconds) ?? asNumber(source.retryAfter),
  };
}

/** Status-code fallback, used only when no explicit code was supplied. */
function flagFromStatus(status: number): OtpFailureFlag {
  if (status === 400 || status === 401) return 'wrong-otp';
  if (status === 410) return 'expired-otp';
  if (status === 429) return 'account-locked';

  return 'unknown';
}

/**
 * A failure with no status at all is a request that never completed:
 * either the browser's own `TypeError` from `fetch()`, or our
 * `AuthApiError`, which only omits `status` for network failures.
 */
function isNetworkFailure(error: unknown, status?: number): boolean {
  if (status !== undefined) return false;
  if (error instanceof TypeError) return true;

  return error instanceof Error && error.name === 'AuthApiError';
}

/**
 * Maps an error thrown by `verifyOtp()` / `resendOtp()` onto a UI flag.
 *
 * Precedence: explicit error code, then HTTP status, then network
 * detection, then `unknown`. The message always comes from this file's
 * own table, so a stack trace or SQL string from the backend can never
 * reach the screen.
 */
export function mapOtpFailure(error: unknown): OtpFailureState {
  const { status, code, retryAfterSeconds } = readFailureSource(error);

  const explicit = code ? CODE_FLAGS[code.toUpperCase()] : undefined;
  const flag: OtpFailureFlag =
    explicit ??
    (status !== undefined ? flagFromStatus(status) : undefined) ??
    (isNetworkFailure(error, status) ? 'network-error' : 'unknown');

  let message = FAILURE_MESSAGES[flag];
  if (flag === 'account-locked' && retryAfterSeconds !== undefined) {
    message = `Too many failed attempts. Try again in ${formatTime(
      retryAfterSeconds
    )}.`;
  }

  return { flag, message, retryAfterSeconds };
}

/**
 * State controller for the OTP verification screen.
 *
 * Bind the resend button with `disabled={!isResendEnabled}`; after a
 * successful resend call `startTimer()` and `clearOtpFailure()` together.
 */
export function useOtpTimer(options: UseOtpTimerOptions = {}): OtpTimerState {
  const {
    length = OTP_LENGTH,
    startSeconds = DEFAULT_START_SECONDS,
    autoStart = true,
    onComplete,
    onExpire,
  } = options;

  const [digits, setDigits] = useState<string[]>(() =>
    Array.from({ length }, () => '')
  );
  const [secondsLeft, setSecondsLeft] = useState(() =>
    autoStart ? startSeconds : 0
  );
  const [isRunning, setIsRunning] = useState(autoStart);
  const [otpFailure, setOtpFailure] = useState<OtpFailureState | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const onCompleteRef = useRef(onComplete);
  const onExpireRef = useRef(onExpire);
  const notifiedCodeRef = useRef('');

  // Keep the latest callbacks without restarting the timer effect.
  useEffect(() => {
    onCompleteRef.current = onComplete;
    onExpireRef.current = onExpire;
  });

  // One interval for the whole countdown; it stops itself at 00:00.
  useEffect(() => {
    if (!isRunning) return;

    const id = window.setInterval(() => {
      setSecondsLeft((previous) => (previous <= 1 ? 0 : previous - 1));
    }, 1000);

    return () => window.clearInterval(id);
  }, [isRunning]);

  // Fires `onExpire` exactly once, when the counter lands on 00:00.
  useEffect(() => {
    if (!isRunning || secondsLeft !== 0) return;

    setIsRunning(false);
    onExpireRef.current?.();
  }, [isRunning, secondsLeft]);

  const code = digits.join('');
  const isComplete = length > 0 && digits.every((digit) => digit !== '');

  // Fires `onComplete` once per completed code; backspacing resets it so
  // the same code can be re-entered and submitted again.
  useEffect(() => {
    if (!isComplete) {
      notifiedCodeRef.current = '';
      return;
    }
    if (code === notifiedCodeRef.current) return;

    notifiedCodeRef.current = code;
    onCompleteRef.current?.(code);
  }, [code, isComplete]);

  const focusBox = useCallback((index: number) => {
    inputRefs.current[index]?.focus();
    inputRefs.current[index]?.select();
  }, []);

  /** Callback ref for a box: `ref={setInputRef(index)}`. */
  const setInputRef = useCallback(
    (index: number) => (node: HTMLInputElement | null) => {
      inputRefs.current[index] = node;
    },
    []
  );

  /** Writes digits from `startIndex` onwards and focuses where they end. */
  const fillFrom = useCallback(
    (startIndex: number, entered: string) => {
      setDigits((previous) => {
        const next = [...previous];

        for (let i = 0; i < entered.length && startIndex + i < length; i += 1) {
          next[startIndex + i] = entered[i];
        }

        return next;
      });

      focusBox(Math.min(startIndex + entered.length, length - 1));
    },
    [focusBox, length]
  );

  /**
   * `onChange` for a box. Accepts a single digit, or several digits when
   * something (drag and drop, an input method) bypassed the paste event.
   */
  const handleChange = useCallback(
    (index: number, value: string) => {
      const typed = value.replace(/\D/g, '');

      if (typed.length > 1) {
        fillFrom(index, typed);
        return;
      }

      setDigits((previous) => {
        const next = [...previous];
        next[index] = typed;
        return next;
      });

      // A typed digit jumps ahead; clearing a box leaves focus alone.
      if (typed !== '') focusBox(Math.min(index + 1, length - 1));
    },
    [fillFrom, focusBox, length]
  );

  /**
   * `onKeyDown` for a box: Backspace always deletes exactly one digit and
   * steps focus back. When the current box holds a digit that one is
   * cleared; when it is already empty the previous box's digit is cleared
   * instead, so the caret never has to visit a box to empty it.
   */
  const handleKeyDown = useCallback(
    (index: number, event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'Backspace') return;

      event.preventDefault();

      // Focus one step ahead of a filled box means "delete behind me".
      const clearsIndex = digits[index] !== '' ? index : index - 1;
      if (clearsIndex < 0) return;

      setDigits((previous) => {
        if (previous[clearsIndex] === '') return previous;

        const next = [...previous];
        next[clearsIndex] = '';
        return next;
      });

      if (index > 0) focusBox(index - 1);
    },
    [digits, focusBox]
  );

  /**
   * `onPaste` for a box. A full-length code fills every box from the
   * first one, so the order is right wherever the caret was sitting; a
   * shorter paste drops in at the caret, or restarts at box one if it
   * would run past the last box.
   */
  const handlePaste = useCallback(
    (index: number, event: ClipboardEvent<HTMLInputElement>) => {
      event.preventDefault();

      const pasted = (event.clipboardData?.getData('text') ?? '').replace(
        /\D/g,
        ''
      );
      if (pasted === '') return;

      const startsAtFirstBox =
        pasted.length >= length || index + pasted.length > length;
      fillFrom(startsAtFirstBox ? 0 : index, pasted);
    },
    [fillFrom, length]
  );

  /** Clears every box (and the completion flag) without moving focus. */
  const clearDigits = useCallback(() => {
    setDigits(Array.from({ length }, () => ''));
    notifiedCodeRef.current = '';
  }, [length]);

  /** Restarts the countdown, e.g. right after a successful resend. */
  const startTimer = useCallback(
    (seconds: number = startSeconds) => {
      setSecondsLeft(seconds);
      setIsRunning(seconds > 0);
    },
    [startSeconds]
  );

  /** Pauses the countdown where it is. */
  const stopTimer = useCallback(() => setIsRunning(false), []);

  /**
   * `catch` handler for `verifyOtp()`. Maps the failure, stores it for
   * rendering and hands the mapped state back for anything else the
   * screen needs to do with it.
   */
  const handleVerifyError = useCallback((error: unknown): OtpFailureState => {
    const failure = mapOtpFailure(error);
    setOtpFailure(failure);
    return failure;
  }, []);

  const clearOtpFailure = useCallback(() => setOtpFailure(null), []);

  return {
    // Countdown
    secondsLeft,
    formattedTime: formatTime(secondsLeft),
    isRunning,
    isResendEnabled: secondsLeft === 0,
    startTimer,
    stopTimer,

    // Digit boxes
    digits,
    code,
    isComplete,
    setInputRef,
    focusBox,
    handleChange,
    handleKeyDown,
    handlePaste,
    clearDigits,

    // Failure flags
    otpFailure,
    isWrongOtp: otpFailure?.flag === 'wrong-otp',
    isExpiredOtp: otpFailure?.flag === 'expired-otp',
    isAccountLocked: otpFailure?.flag === 'account-locked',
    handleVerifyError,
    clearOtpFailure,
  };
}

/** Everything {@link useOtpTimer} hands back to the screen. */
export interface OtpTimerState {
  /** Whole seconds left, 0 once the countdown finishes. */
  secondsLeft: number;
  /** `secondsLeft` rendered as `mm:ss`, e.g. "00:59". */
  formattedTime: string;
  /** True while the countdown is ticking. */
  isRunning: boolean;
  /** True only once the countdown has reached 00:00. */
  isResendEnabled: boolean;
  /** Restarts the countdown (defaults to the configured start value). */
  startTimer: (seconds?: number) => void;
  /** Pauses the countdown where it is. */
  stopTimer: () => void;

  /** One entry per box: a digit, or '' when the box is empty. */
  digits: string[];
  /** All boxes joined; only meaningful while `isComplete`. */
  code: string;
  /** True when every box holds a digit. */
  isComplete: boolean;
  /** Callback ref for a box: `ref={setInputRef(index)}`. */
  setInputRef: (index: number) => (node: HTMLInputElement | null) => void;
  /** Moves the caret into a box, selecting whatever is in it. */
  focusBox: (index: number) => void;
  /** `onChange` for a box. */
  handleChange: (index: number, value: string) => void;
  /** `onKeyDown` for a box. */
  handleKeyDown: (
    index: number,
    event: KeyboardEvent<HTMLInputElement>
  ) => void;
  /** `onPaste` for a box. */
  handlePaste: (index: number, event: ClipboardEvent<HTMLInputElement>) => void;
  /** Empties every box. */
  clearDigits: () => void;

  /** Mapped failure to render, or null when there is nothing to show. */
  otpFailure: OtpFailureState | null;
  /** Shorthand flags for conditional rendering. */
  isWrongOtp: boolean;
  isExpiredOtp: boolean;
  isAccountLocked: boolean;
  /** `catch` handler that maps and stores an API failure. */
  handleVerifyError: (error: unknown) => OtpFailureState;
  /** Clears the stored failure, e.g. when the user retypes. */
  clearOtpFailure: () => void;
}