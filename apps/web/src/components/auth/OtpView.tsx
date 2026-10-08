"use client";

import { useState } from "react";
import AuthCard from "./AuthCard";

interface OtpViewProps {
  title?: string;
  subtitle?: string;
  destination?: string;
  onSubmit?: (otp: string) => void;
  onResend?: () => void;
  loading?: boolean;
  disabled?: boolean;
  error?: string;
}

export default function OtpView({
  title = "Verify Your Account",
  subtitle = "Enter the 6-digit OTP sent to your registered contact.",
  destination = "user@***.com",
  onSubmit,
  onResend,
  loading = false,
  disabled = false,
  error,
}: OtpViewProps) {
  const [otp, setOtp] = useState<string[]>([
    "",
    "",
    "",
    "",
    "",
    "",
  ]);

  const handleOtpChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, "").slice(-1);

    const newOtp = [...otp];
    newOtp[index] = digit;
    setOtp(newOtp);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit?.(otp.join(""));
  };

  const isSubmitDisabled = disabled || loading;

  return (
    <AuthCard title={title} subtitle={subtitle}>
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* OTP Destination */}
        <p className="text-center text-xs text-slate-500">
          Sent to{" "}
          <span className="font-semibold text-slate-700">
            {destination}
          </span>
        </p>

        {/* OTP Boxes */}
        <div className="flex justify-center gap-2 sm:gap-3">
          {otp.map((digit, index) => (
            <input
              key={index}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={(e) => handleOtpChange(index, e.target.value)}
              className="h-11 w-10 rounded-lg border border-slate-300 text-center text-lg font-semibold text-slate-900 outline-none transition-colors focus:border-slate-900 focus:ring-1 focus:ring-slate-900 sm:h-12 sm:w-12"
              aria-label={`OTP digit ${index + 1}`}
            />
          ))}
        </div>

        {/* Resend OTP */}
        <div className="text-center text-xs text-slate-500">
          <p>Resend in 00:59</p>

          <button
            type="button"
            onClick={onResend}
            className="mt-1 font-semibold text-slate-900 underline hover:text-slate-700"
          >
            Resend OTP
          </button>
        </div>

        {/* Error Message */}
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600"
          >
            {error}
          </div>
        )}

        {/* Verify Button */}
        <button
          type="submit"
          disabled={isSubmitDisabled}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading && (
            <svg
              className="h-4 w-4 animate-spin text-white"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v8H4z"
              />
            </svg>
          )}

          <span>
            {loading ? "Verifying..." : "Verify & Proceed"}
          </span>
        </button>
      </form>
    </AuthCard>
  );
}

export { OtpView };